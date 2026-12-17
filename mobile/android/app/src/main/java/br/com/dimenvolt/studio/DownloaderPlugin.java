package br.com.dimenvolt.studio;

import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Salva arquivos (PDF etc.) em Downloads/DimenVolt.
 *
 * Usa MediaStore no Android 10+ (sem permissão) e o caminho público legado no
 * Android 8/9. O WebView não tem download nativo; este plugin dá ao app o
 * mesmo destino de um download do navegador.
 */
@CapacitorPlugin(name = "Downloader")
public class DownloaderPlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String filename = call.getString("filename");
        String base64 = call.getString("data");
        String mimeType = call.getString("mimeType", "application/pdf");

        if (filename == null || filename.isEmpty() || base64 == null) {
            call.reject("filename e data são obrigatórios");
            return;
        }
        filename = filename.replaceAll("[\\\\/:*?\"<>|]", "-");

        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            String relativeDir = Environment.DIRECTORY_DOWNLOADS + "/DimenVolt";
            String savedPath;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, relativeDir);
                Uri uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("MediaStore recusou o arquivo");
                try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
                    if (os == null) throw new IllegalStateException("destino indisponível");
                    os.write(bytes);
                }
                savedPath = relativeDir + "/" + filename;
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "DimenVolt");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("não foi possível criar " + dir);
                File out = new File(dir, filename);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(bytes);
                }
                savedPath = out.getAbsolutePath();
            }

            Toast.makeText(getContext(), "Salvo em Downloads/DimenVolt", Toast.LENGTH_LONG).show();
            JSObject ret = new JSObject();
            ret.put("path", savedPath);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Falha ao salvar o arquivo: " + e.getMessage(), e);
        }
    }
}
