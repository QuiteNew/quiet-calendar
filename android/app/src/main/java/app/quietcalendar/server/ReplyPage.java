package app.quietcalendar.server;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * One answer to a sync, with the same limit as server/store.ts: about
 * PAGE_CHARS of entry text. A larger answer comes in parts, and "more" tells
 * the device to ask again from the "seq" it got.
 */
final class ReplyPage {
    static final int PAGE_CHARS = 512 * 1024;

    private final JSONArray changes = new JSONArray();
    private long chars = 0;
    private long seq = -1;
    private boolean more = false;

    /**
     * Adds one stored change, `data` being null for a delete. Returns false,
     * and adds nothing, once the page is full.
     */
    boolean add(String id, String kind, String data, long updatedAt, long changeSeq)
            throws JSONException {
        long size = (data == null ? 0 : data.length()) + id.length() + 64;
        if (changes.length() > 0 && chars + size > PAGE_CHARS) {
            more = true;
            return false;
        }
        changes.put(
                new JSONObject()
                        .put("id", id)
                        .put("kind", kind)
                        .put("data", data == null ? JSONObject.NULL : new JSONObject(data))
                        .put("updatedAt", updatedAt)
                        .put("deleted", data == null));
        chars += size;
        seq = changeSeq;
        return true;
    }

    /** The answer. `latest` is the number to give when nothing was added. */
    JSONObject toJson(long latest) throws JSONException {
        return new JSONObject()
                .put("seq", seq >= 0 ? seq : latest)
                .put("changes", changes)
                .put("more", more);
    }
}
