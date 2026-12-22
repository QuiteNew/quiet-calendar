package app.quietcalendar.server;

import android.content.res.AssetManager;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/**
 * A small HTTP server with the same API as the Node sync server: GET
 * /api/health and POST /api/sync with the token in a Bearer header. Like the
 * Node server it also serves the web app, here from the copy built into the
 * Android app, so another device only needs a browser. It answers one request
 * per connection, which is all the apps need.
 */
public class HttpServer {

    private static final int MAX_HEADER_BYTES = 16 * 1024;
    private static final int MAX_BODY_BYTES = 1024 * 1024;
    /**
     * Connections served at once. Browsers open spare connections ahead of
     * time and leave them idle, so a handful of threads could all end up
     * waiting on those while a real request queued behind them.
     */
    private static final int MAX_CONNECTIONS = 32;
    /** Connections that wait for a thread; past this they are closed. */
    private static final int MAX_WAITING = 256;
    /** How long a connection may take to send its request line and headers. */
    private static final int HEAD_TIMEOUT_MS = 5_000;
    /** How long it may then take to send the body. */
    private static final int BODY_TIMEOUT_MS = 15_000;

    private final ServerSocket socket;
    private final SyncStore store;
    private final AssetManager assets;
    private final byte[] tokenDigest;
    private final ThreadPoolExecutor workers =
            new ThreadPoolExecutor(
                    MAX_CONNECTIONS,
                    MAX_CONNECTIONS,
                    30,
                    TimeUnit.SECONDS,
                    new LinkedBlockingQueue<>(MAX_WAITING));

    public HttpServer(int port, SyncStore store, AssetManager assets, String token)
            throws IOException {
        this.store = store;
        this.assets = assets;
        this.tokenDigest = sha256(token);
        workers.allowCoreThreadTimeOut(true);
        this.socket = new ServerSocket(port, 50, InetAddress.getByName("0.0.0.0"));
        Thread accept = new Thread(this::acceptLoop, "sync-server");
        accept.setDaemon(true);
        accept.start();
    }

    public void stop() {
        try {
            socket.close();
        } catch (IOException ignored) {
        }
        workers.shutdownNow();
    }

    private void acceptLoop() {
        while (!socket.isClosed()) {
            try {
                Socket client = socket.accept();
                try {
                    workers.execute(() -> serve(client));
                } catch (RejectedExecutionException busy) {
                    // Every thread is taken and the queue is full; the client can try again.
                    client.close();
                }
            } catch (IOException e) {
                // The socket was closed by stop().
            }
        }
    }

    /** What to send back. */
    static class Response {
        final int status;
        final String type;
        final byte[] body;
        String cache = "no-store";
        boolean headOnly = false;

        Response(int status, String type, byte[] body) {
            this.status = status;
            this.type = type;
            this.body = body;
        }

        static Response json(int status, JSONObject body) {
            return new Response(
                    status, "application/json", body.toString().getBytes(StandardCharsets.UTF_8));
        }

        static Response error(int status, String message) {
            try {
                return json(status, new JSONObject().put("error", message));
            } catch (Exception e) {
                return new Response(status, "text/plain", message.getBytes(StandardCharsets.UTF_8));
            }
        }
    }

    private void serve(Socket client) {
        try (Socket s = client) {
            s.setSoTimeout(HEAD_TIMEOUT_MS);
            InputStream in = s.getInputStream();
            String head = readHead(in);
            s.setSoTimeout(BODY_TIMEOUT_MS);
            Response response;
            if (head == null) {
                response = Response.error(400, "Bad request.");
            } else {
                String[] lines = head.split("\r\n");
                String[] start = lines[0].split(" ");
                Map<String, String> headers = new HashMap<>();
                for (int i = 1; i < lines.length; i++) {
                    int colon = lines[i].indexOf(':');
                    if (colon > 0) {
                        headers.put(
                                lines[i].substring(0, colon).trim().toLowerCase(Locale.ROOT),
                                lines[i].substring(colon + 1).trim());
                    }
                }
                response =
                        start.length < 2
                                ? Response.error(400, "Bad request.")
                                : route(start[0], start[1], headers, in);
            }
            write(s.getOutputStream(), response);
        } catch (Exception e) {
            // A client that hung up or timed out; nothing to answer.
        }
    }

    private Response route(String method, String target, Map<String, String> headers, InputStream in)
            throws IOException {
        int query = target.indexOf('?');
        String path = query >= 0 ? target.substring(0, query) : target;

        if (path.startsWith("/api/") && method.equals("OPTIONS")) {
            return new Response(204, null, new byte[0]);
        }
        if (path.equals("/api/health")) {
            try {
                return Response.json(200, new JSONObject().put("ok", true));
            } catch (Exception e) {
                return Response.error(500, "Something went wrong on the server.");
            }
        }
        if (path.equals("/api/sync")) {
            if (!method.equals("POST")) return Response.error(405, "Use POST.");
            if (!isAuthorized(headers.get("authorization"))) {
                return Response.error(401, "Wrong token.");
            }
            long length;
            try {
                length = Long.parseLong(headers.getOrDefault("content-length", "0"));
            } catch (NumberFormatException e) {
                return Response.error(400, "Bad request.");
            }
            if (length < 0) return Response.error(400, "Bad request.");
            if (length > MAX_BODY_BYTES) return Response.error(413, "Request is too large.");
            byte[] body = in.readNBytes((int) length);
            return sync(new String(body, StandardCharsets.UTF_8));
        }
        if (path.startsWith("/api/")) return Response.error(404, "Not found.");
        return file(method, path);
    }

    /** Serves the web app built into the Android app. Paths that aren't a file get index.html. */
    private Response file(String method, String path) {
        if (!method.equals("GET") && !method.equals("HEAD")) return Response.error(405, "Use GET.");
        String decoded;
        try {
            decoded = URLDecoder.decode(path.replace("+", "%2B"), "UTF-8");
        } catch (Exception e) {
            return Response.error(400, "Bad request.");
        }
        String name = decoded.replaceAll("^/+", "");
        // Never serve anything outside the web app.
        for (String part : name.split("/")) {
            if (part.equals("..") || part.equals(".")) return Response.error(404, "Not found.");
        }
        byte[] body = name.isEmpty() ? null : readAsset("public/" + name);
        if (body == null) {
            name = "index.html";
            body = readAsset("public/index.html");
        }
        if (body == null) return Response.error(404, "Not found.");
        Response r = new Response(200, typeOf(name), body);
        // Built files have a hash in their name, so they can be kept forever.
        r.cache = name.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache";
        r.headOnly = method.equals("HEAD");
        return r;
    }

    private byte[] readAsset(String name) {
        try (InputStream in = assets.open(name)) {
            return in.readAllBytes();
        } catch (FileNotFoundException e) {
            return null;
        } catch (IOException e) {
            // A folder, or a file that can't be read.
            return null;
        }
    }

    private static String typeOf(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html")) return "text/html; charset=utf-8";
        if (n.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (n.endsWith(".css")) return "text/css; charset=utf-8";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }

    private Response sync(String body) {
        SyncRequest request;
        try {
            request = SyncRequest.parse(body);
        } catch (SyncRequest.Invalid e) {
            return Response.error(400, e.getMessage());
        }
        try {
            // Before the changes are saved, which moves the database on.
            String server = store.identify(request.since);
            store.apply(request.changes);
            return Response.json(
                    200, store.changesSince(request.since).put("server", server));
        } catch (Exception e) {
            return Response.error(500, "Something went wrong on the server.");
        }
    }

    private boolean isAuthorized(String header) {
        String given = header != null && header.startsWith("Bearer ") ? header.substring(7) : "";
        return MessageDigest.isEqual(sha256(given), tokenDigest);
    }

    private static byte[] sha256(String text) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Reads up to the blank line after the headers, or null if it is too long,
     * cut off, or ends a line with a bare line feed, which HTTP doesn't allow
     * and the Node server refuses too.
     */
    private static String readHead(InputStream in) throws IOException {
        ByteArrayOutputStream head = new ByteArrayOutputStream();
        int previous = -1;
        int lineLength = 0;
        while (head.size() < MAX_HEADER_BYTES) {
            int b = in.read();
            if (b < 0) return null;
            head.write(b);
            if (b == '\n') {
                if (previous != '\r') return null;
                // Only the line ending itself: the blank line after the headers.
                if (lineLength == 1) return head.toString("ISO-8859-1").trim();
                lineLength = 0;
            } else {
                lineLength++;
            }
            previous = b;
        }
        return null;
    }

    private static void write(OutputStream out, Response r) throws IOException {
        StringBuilder head = new StringBuilder();
        head.append("HTTP/1.1 ").append(r.status).append(' ').append(reason(r.status)).append("\r\n");
        if (r.type != null) head.append("Content-Type: ").append(r.type).append("\r\n");
        head.append("Content-Length: ").append(r.body.length).append("\r\n");
        head.append("Cache-Control: ").append(r.cache).append("\r\n");
        // Other devices' pages call this server from another origin. The token
        // travels in a header, not a cookie, so a page without it gets nothing.
        head.append("Access-Control-Allow-Origin: *\r\n");
        head.append("Access-Control-Allow-Methods: POST, GET, OPTIONS\r\n");
        head.append("Access-Control-Allow-Headers: Authorization, Content-Type\r\n");
        head.append("Access-Control-Max-Age: 86400\r\n");
        head.append("Connection: close\r\n\r\n");
        out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
        if (!r.headOnly) out.write(r.body);
        out.flush();
    }

    private static String reason(int status) {
        switch (status) {
            case 200: return "OK";
            case 204: return "No Content";
            case 400: return "Bad Request";
            case 401: return "Unauthorized";
            case 404: return "Not Found";
            case 405: return "Method Not Allowed";
            case 413: return "Payload Too Large";
            default: return "Internal Server Error";
        }
    }
}
