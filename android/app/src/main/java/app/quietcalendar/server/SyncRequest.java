package app.quietcalendar.server;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** A checked sync request, with the same rules and messages as server/validate.ts. */
public class SyncRequest {

    public static final int MAX_CHANGES = 1000;
    /** The latest time a date can hold, in ms, as in server/validate.ts. */
    public static final double LATEST_TIME = 8.64e15;

    public final long since;
    public final List<SyncStore.Change> changes;

    private SyncRequest(long since, List<SyncStore.Change> changes) {
        this.since = since;
        this.changes = changes;
    }

    /** Thrown with a message that can be sent back as it is. */
    public static class Invalid extends Exception {
        Invalid(String message) {
            super(message);
        }
    }

    private static boolean isWholeNumber(Object v) {
        return v instanceof Number && ((Number) v).doubleValue() == Math.floor(((Number) v).doubleValue());
    }

    public static SyncRequest parse(String body) throws Invalid {
        JSONObject json;
        try {
            json = new JSONObject(body);
        } catch (Exception e) {
            throw new Invalid("Expected a JSON object.");
        }
        Object since = json.opt("since");
        if (!isWholeNumber(since) || ((Number) since).longValue() < 0) {
            throw new Invalid("\"since\" must be a whole number of 0 or more.");
        }
        JSONArray list = json.optJSONArray("changes");
        if (list == null) throw new Invalid("\"changes\" must be a list.");
        if (list.length() > MAX_CHANGES) {
            throw new Invalid("Send at most " + MAX_CHANGES + " changes at a time.");
        }
        List<SyncStore.Change> changes = new ArrayList<>();
        for (int i = 0; i < list.length(); i++) {
            JSONObject c = list.optJSONObject(i);
            if (c == null) throw new Invalid("Each change must be an object.");
            changes.add(change(c));
        }
        return new SyncRequest(((Number) since).longValue(), changes);
    }

    private static SyncStore.Change change(JSONObject c) throws Invalid {
        Object id = c.opt("id");
        if (!(id instanceof String) || ((String) id).isEmpty() || ((String) id).length() > 100) {
            throw new Invalid("Each change needs an \"id\" of 1 to 100 characters.");
        }
        Object kind = c.opt("kind");
        if (!"reminder".equals(kind) && !"block".equals(kind)
                && !"checklist".equals(kind) && !"checks".equals(kind)) {
            throw new Invalid(
                    "\"kind\" must be \"reminder\", \"block\", \"checklist\" or \"checks\".");
        }
        Object updatedAt = c.opt("updatedAt");
        // A change time past the latest a date can hold, such as 1e300, can't
        // be a real one and would win over every later change to the entry.
        if (!(updatedAt instanceof Number)
                || !(((Number) updatedAt).doubleValue() >= 0
                        && ((Number) updatedAt).doubleValue() <= LATEST_TIME)) {
            throw new Invalid("\"updatedAt\" must be a time in ms.");
        }
        Object deleted = c.opt("deleted");
        if (!(deleted instanceof Boolean)) throw new Invalid("\"deleted\" must be true or false.");
        JSONObject data = c.optJSONObject("data");
        if (!(Boolean) deleted && data == null) {
            throw new Invalid("\"data\" must be an object unless the entry was deleted.");
        }
        return new SyncStore.Change(
                (String) id,
                (String) kind,
                (Boolean) deleted ? null : data.toString(),
                ((Number) updatedAt).longValue(),
                (Boolean) deleted);
    }
}
