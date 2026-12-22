package app.quietcalendar.server;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.util.List;
import java.util.UUID;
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
        super(context, "sync-server.db", null, 2);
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
        createSettings(db);
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        if (oldVersion < 2) createSettings(db);
    }

    private static void createSettings(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    }

    /**
     * Which database this is, with the same rules as in server/store.ts: a new
     * one, or one that a device has come further than, gets a new id, so
     * devices can tell that changes were lost and send everything again.
     */
    public synchronized String identify(long since) {
        SQLiteDatabase db = getWritableDatabase();
        try (Cursor c = db.rawQuery("SELECT value FROM settings WHERE key = 'server-id'", null)) {
            if (c.moveToFirst() && since <= currentSeq(db)) return c.getString(0);
        }
        ContentValues row = new ContentValues();
        row.put("key", "server-id");
        row.put("value", UUID.randomUUID().toString());
        db.insertWithOnConflict("settings", null, row, SQLiteDatabase.CONFLICT_REPLACE);
        return row.getAsString("value");
    }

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

    /**
     * What changed after `after`, oldest first, and the number to ask from
     * next time. A large answer comes in parts; see ReplyPage.
     */
    public synchronized JSONObject changesSince(long after) throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        ReplyPage page = new ReplyPage();
        try (Cursor c =
                db.rawQuery(
                        "SELECT id, kind, data, updated_at, deleted, seq FROM entries"
                                + " WHERE seq > ? ORDER BY seq",
                        new String[] {Long.toString(after)})) {
            while (c.moveToNext()) {
                boolean deleted = c.getInt(4) == 1;
                String data = deleted ? null : c.getString(2);
                if (!page.add(c.getString(0), c.getString(1), data, c.getLong(3), c.getLong(5))) {
                    break;
                }
            }
        }
        // Lower than `after` when this database lost changes it once had.
        return page.toJson(currentSeq(db));
    }
}
