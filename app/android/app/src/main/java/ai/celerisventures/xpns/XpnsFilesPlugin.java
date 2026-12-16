package ai.celerisventures.xpns;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.Window;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Downloads in the app behave like in other apps: the file is kept in the phone's Downloads folder
 * (Downloads/XPNS) and opened straight away in the app that handles it (Excel, Sheets, a PDF viewer).
 * The web code writes the file to the app's cache first and passes its path here.
 */
@CapacitorPlugin(name = "XpnsFiles")
public class XpnsFilesPlugin extends Plugin {

    /**
     * Follows XPNS's light or dark theme: the strip behind the status and navigation bars takes the
     * page colour, and the bar icons turn dark on light or light on dark.
     */
    @PluginMethod
    public void setBars(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            Window window = activity.getWindow();
            window.setBackgroundDrawable(new ColorDrawable(Color.parseColor(dark ? "#141519" : "#E9E9ED")));
            WindowInsetsControllerCompat bars = new WindowInsetsControllerCompat(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(!dark);
            bars.setAppearanceLightNavigationBars(!dark);
            call.resolve();
        });
    }

    @PluginMethod
    public void saveAndOpen(PluginCall call) {
        String path = call.getString("path");
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        boolean keepCopy = Boolean.TRUE.equals(call.getBoolean("save", true));
        if (path == null || name == null) {
            call.reject("A file path and name are needed.");
            return;
        }
        Context context = getContext();
        File file;
        try {
            File cache = context.getCacheDir().getCanonicalFile();
            file = new File(cache, path).getCanonicalFile();
            // Only files XPNS itself wrote to its cache, never anything else on the phone.
            if (!file.getPath().startsWith(cache.getPath() + File.separator) || !file.isFile()) {
                call.reject("File not found.");
                return;
            }
        } catch (IOException e) {
            call.reject("File not found.", e);
            return;
        }

        boolean saved = false;
        try {
            saved = keepCopy && saveToDownloads(context, file, name, mime);
        } catch (IOException | RuntimeException ignored) {
            // Opening still works without the copy in Downloads.
        }

        if (saved) {
            getActivity().runOnUiThread(() -> Toast.makeText(context, "Saved to Downloads/XPNS", Toast.LENGTH_SHORT).show());
        }

        boolean opened = false;
        try {
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
            Intent view = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(view);
            opened = true;
        } catch (ActivityNotFoundException | IllegalArgumentException ignored) {
            // No app on this phone opens this kind of file: the web code offers the share sheet.
        }

        JSObject result = new JSObject();
        result.put("saved", saved);
        result.put("opened", opened);
        call.resolve(result);
    }

    /** A copy in Downloads/XPNS, visible in the Files app. Android 10+ needs no storage permission for this. */
    private static boolean saveToDownloads(Context context, File file, String name, String mime) throws IOException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return false;
        }
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, name);
        values.put(MediaStore.Downloads.MIME_TYPE, mime);
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/XPNS");
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri item = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (item == null) {
            return false;
        }
        try (InputStream in = new FileInputStream(file); OutputStream out = resolver.openOutputStream(item)) {
            if (out == null) {
                throw new IOException("No output stream");
            }
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
        } catch (IOException e) {
            resolver.delete(item, null, null);
            throw e;
        }
        values.clear();
        values.put(MediaStore.Downloads.IS_PENDING, 0);
        resolver.update(item, values, null, null);
        return true;
    }
}
