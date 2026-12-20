package app.quietcalendar.server;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone's copy of the sync server's database, with the same rules as
 * server/store.ts: every saved change gets a new sequence number, the newest
 * edit wins, a tie keeps what is stored, and deletes are kept so other devices
 * hear about them.
 */
public class SyncStore extends SQLiteOpenHelper {

    /** A reminder or time block as it travels between devices. */
    public static class Change {
        public final String id;
        public final String kind;
        /** The entry as JSON text, or null when it was deleted. */
        public final String data;
        public final long updatedAt;
        public final boolean deleted;

        public Change(String id, String kind, String data, long updatedAt, boolean deleted) {
            this.id = id;
            this.kind = kind;
            this.data = data;
            this.updatedAt = updatedAt;
            this.deleted = deleted;
        }
    }

    public SyncStore(Context context) {
        super(context, "sync-server.db", null, 1);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
                "CREATE TABLE entries ("
                        + "id TEXT PRIMARY KEY,"
                        + "kind TEXT NOT NULL,"
                        + "data TEXT,"
                        + "updated_at INTEGER NOT NULL,"
                        + "deleted INTEGER NOT NULL DEFAULT 0,"
                        + "seq INTEGER NOT NULL)");
        db.execSQL("CREATE INDEX entries_seq ON entries (seq)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {}

    private static long currentSeq(SQLiteDatabase db) {
        try (Cursor c = db.rawQuery("SELECT COALESCE(MAX(seq), 0) FROM entries", null)) {
            c.moveToFirst();
            return c.getLong(0);
        }
    }

    /**
     * Saves changes. A change older than what is already stored is ignored, and
     * the stored one goes out again, so the device that sent it gets it back.
     */
    public synchronized void apply(List<Change> changes) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            long seq = currentSeq(db);
            for (Change c : changes) {
                try (Cursor existing =
                        db.rawQuery(
                                "SELECT updated_at FROM entries WHERE id = ?",
                                new String[] {c.id})) {
                    if (existing.moveToFirst() && existing.getLong(0) >= c.updatedAt) {
                        ContentValues bump = new ContentValues();
                        bump.put("seq", ++seq);
                        db.update("entries", bump, "id = ?", new String[] {c.id});
                        continue;
                    }
                }
                ContentValues row = new ContentValues();
                row.put("id", c.id);
                row.put("kind", c.kind);
                if (c.deleted) row.putNull("data");
                else row.put("data", c.data);
                row.put("updated_at", c.updatedAt);
                row.put("deleted", c.deleted ? 1 : 0);
                row.put("seq", ++seq);
                db.insertWithOnConflict("entries", null, row, SQLiteDatabase.CONFLICT_REPLACE);
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }

    /** Everything changed after `after`, and the latest number to ask from next time. */
    public synchronized JSONObject changesSince(long after) throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        JSONArray changes = new JSONArray();
        long last = -1;
        try (Cursor c =
                db.rawQuery(
                        "SELECT id, kind, data, updated_at, deleted, seq FROM entries"
                                + " WHERE seq > ? ORDER BY seq",
                        new String[] {Long.toString(after)})) {
            while (c.moveToNext()) {
                boolean deleted = c.getInt(4) == 1;
                changes.put(
                        new JSONObject()
                                .put("id", c.getString(0))
                                .put("kind", c.getString(1))
                                .put("data", deleted ? JSONObject.NULL : new JSONObject(c.getString(2)))
                                .put("updatedAt", c.getLong(3))
                                .put("deleted", deleted));
                last = c.getLong(5);
            }
        }
        long seq = last >= 0 ? last : Math.max(after, currentSeq(db));
        return new JSONObject().put("seq", seq).put("changes", changes);
    }
}
