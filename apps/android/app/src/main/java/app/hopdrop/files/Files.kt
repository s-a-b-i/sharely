package app.hopdrop.files

import android.app.DownloadManager
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import app.hopdrop.core.Format
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel

fun mimeOf(name: String): String =
    MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"

/** A file to send. It is read in blocks while it goes out, never loaded whole. */
class Source(
    private val context: Context,
    private val uri: Uri,
    val name: String,
    val dir: String,
    val size: Long,
    val mime: String,
    /** Files shared from another app stay open: the permission to read them ends with the share screen. */
    private var held: ParcelFileDescriptor? = null,
    private val temp: File? = null,
) {
    fun open(): FileChannel {
        val pfd = held?.dup() ?: context.contentResolver.openFileDescriptor(uri, "r") ?: throw IOException("Cannot open $name")
        return ParcelFileDescriptor.AutoCloseInputStream(pfd).channel
    }

    /** How many transfers still read it; the last one lets it go. */
    private val users = AtomicInteger(1)

    fun sharedBy(n: Int) = users.set(n)

    fun release() {
        if (users.decrementAndGet() > 0) return
        runCatching { held?.close() }
        held = null
        temp?.delete()
    }

    companion object {
        private const val KEEP_OPEN = 200

        /** Turns picked or shared content into sources. Run off the main thread. */
        fun from(context: Context, uris: List<Uri>, keepOpen: Boolean = false): List<Source> =
            uris.distinct().mapIndexedNotNull { i, uri -> one(context, uri, "", null, keepOpen && i < KEEP_OPEN) }

        private fun one(context: Context, uri: Uri, dir: String, knownName: String?, keepOpen: Boolean): Source? {
            val cr = context.contentResolver
            // Another app could hand over a path into this app's own private files; never send those.
            if (uri.scheme == ContentResolver.SCHEME_FILE) {
                val path = runCatching { File(uri.path.orEmpty()).canonicalPath }.getOrNull() ?: return null
                if (path.startsWith(context.dataDir.canonicalPath)) return null
            }
            var name = knownName
            if (name == null && uri.scheme == ContentResolver.SCHEME_CONTENT) runCatching {
                cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) name = it.getString(0) }
            }
            val mime = cr.getType(uri) ?: mimeOf(name.orEmpty())
            var n = Format.safeSegment(name ?: uri.lastPathSegment?.substringAfterLast('/') ?: "file")
            if (!n.contains('.')) MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)?.let { n = "$n.$it" }

            val pfd = runCatching { cr.openFileDescriptor(uri, "r") }.getOrNull()
            if (pfd != null && pfd.statSize >= 0) {
                val size = pfd.statSize
                if (keepOpen) return Source(context, uri, n, dir, size, mime, held = pfd)
                pfd.close()
                return Source(context, uri, n, dir, size, mime)
            }
            pfd?.close()
            // Some cloud apps only offer a stream of unknown length: copy it first to learn its size.
            return runCatching {
                val tmp = File.createTempFile("out-", null, context.cacheDir)
                (cr.openInputStream(uri) ?: throw IOException("Cannot open $n")).use { input -> tmp.outputStream().use { input.copyTo(it, 1 shl 20) } }
                Source(context, uri, n, dir, tmp.length(), mime, ParcelFileDescriptor.open(tmp, ParcelFileDescriptor.MODE_READ_ONLY), tmp)
            }.getOrNull()
        }

        /** Everything inside a picked folder, keeping its structure. */
        fun fromFolder(context: Context, tree: Uri): List<Source> {
            val cr = context.contentResolver
            val out = ArrayList<Source>()
            val columns = arrayOf(
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
            )

            fun walk(id: String, dir: String) {
                cr.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id), columns, null, null, null)?.use { c ->
                    while (c.moveToNext()) {
                        val child = c.getString(0)
                        val name = c.getString(1) ?: continue
                        if (c.getString(2) == DocumentsContract.Document.MIME_TYPE_DIR) walk(child, "$dir/${Format.safeSegment(name, "folder")}")
                        else one(context, DocumentsContract.buildDocumentUriUsingTree(tree, child), dir, name, false)?.let { out += it }
                    }
                }
            }

            val root = DocumentsContract.getTreeDocumentId(tree)
            val rootName = cr.query(DocumentsContract.buildDocumentUriUsingTree(tree, root), arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)
                ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "Folder"
            walk(root, Format.safeSegment(rootName, "folder"))
            return out
        }
    }
}

/**
 * A file being received. It is written straight into Download/DropKiwi as the bytes arrive and stays invisible to
 * other apps until it is complete, so there is no second copy and no size limit.
 */
class Sink(context: Context, dir: List<String>, name: String) {
    private val cr = context.contentResolver
    val uri: Uri
    private val out: FileChannel

    var written = 0L
        private set

    init {
        val path = (listOf(Environment.DIRECTORY_DOWNLOADS, "DropKiwi") + dir).joinToString("/")
        fun insert(n: String) = cr.insert(
            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
            ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, n)
                put(MediaStore.Downloads.MIME_TYPE, mimeOf(n))
                put(MediaStore.Downloads.RELATIVE_PATH, path)
                put(MediaStore.Downloads.IS_PENDING, 1)
            },
        )
        // Android adds (1), (2) … itself, and gives up after 32 files with the same name.
        uri = runCatching { insert(name) }.getOrNull() ?: insert("${System.currentTimeMillis()}-$name") ?: throw IOException("Cannot create $name")
        val pfd = cr.openFileDescriptor(uri, "rw") ?: throw IOException("Cannot write $name")
        out = ParcelFileDescriptor.AutoCloseOutputStream(pfd).channel
    }

    fun write(bytes: ByteArray) {
        val b = ByteBuffer.wrap(bytes)
        while (b.hasRemaining()) out.write(b)
        written += bytes.size
    }

    /** Continue from [offset] after an interruption. */
    fun seek(offset: Long) {
        if (offset > written) throw IOException("Cannot continue from here")
        out.truncate(offset)
        out.position(offset)
        written = offset
    }

    fun finish() {
        out.close()
        cr.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
    }

    fun abort() {
        runCatching { out.close() }
        runCatching { cr.delete(uri, null, null) }
    }

    companion object {
        /** Removes half-received files from a run that was killed. Called before anything new arrives. */
        fun cleanUp(context: Context) {
            context.cacheDir.listFiles { f -> f.name.startsWith("out-") }?.forEach { it.delete() }
            if (Build.VERSION.SDK_INT < 30) return
            val all = MediaStore.Downloads.EXTERNAL_CONTENT_URI
            runCatching {
                val args = Bundle().apply { putInt(MediaStore.QUERY_ARG_MATCH_PENDING, MediaStore.MATCH_ONLY) }
                context.contentResolver.query(all, arrayOf(MediaStore.Downloads._ID, MediaStore.Downloads.OWNER_PACKAGE_NAME), args, null)?.use { c ->
                    while (c.moveToNext()) if (c.getString(1) == context.packageName) context.contentResolver.delete(ContentUris.withAppendedId(all, c.getLong(0)), null, null)
                }
            }
        }
    }
}

/** Opening and sharing received files. */
object Open {
    fun view(uri: String, name: String): Intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(Uri.parse(uri), mimeOf(name))
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)

    fun share(uris: List<String>, mime: String): Intent {
        val list = ArrayList(uris.map { Uri.parse(it) })
        val i = if (list.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, list[0])
        else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, list)
        return Intent.createChooser(i.setType(mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null)
    }

    /** The system's Downloads screen. */
    fun downloads(): Intent = Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
}
