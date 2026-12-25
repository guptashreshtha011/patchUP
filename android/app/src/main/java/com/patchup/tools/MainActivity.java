package com.patchup.tools;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Receives Android Share Sheet intents (ACTION_SEND / ACTION_SEND_MULTIPLE),
 * caches shared content:// URIs locally so permissions never expire, and
 * forwards metadata to the patchUP web layer.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceSettingsPlugin.class);
        super.onCreate(savedInstanceState);
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }

        JSONArray payload = new JSONArray();
        String fallbackMime = intent.getType() != null ? intent.getType() : "application/octet-stream";

        if (Intent.ACTION_SEND.equals(action)) {
            Uri streamUri = getParcelableExtraCompat(intent, Intent.EXTRA_STREAM);
            if (streamUri != null) {
                appendUriItem(payload, streamUri, fallbackMime);
            } else {
                String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (sharedText != null && !sharedText.isEmpty()) {
                    try {
                        JSONObject item = new JSONObject();
                        item.put("name", "shared-text.txt");
                        item.put("mimeType", "text/plain");
                        item.put("text", sharedText);
                        payload.put(item);
                    } catch (Exception ignored) {
                    }
                }
            }
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            List<Uri> uris = getParcelableArrayListExtraCompat(intent, Intent.EXTRA_STREAM);
            for (Uri uri : uris) {
                appendUriItem(payload, uri, fallbackMime);
            }
        }

        if (payload.length() == 0 || bridge == null || bridge.getWebView() == null) {
            return;
        }

        final String json = payload.toString();
        final String js = "(function(){"
                + "var items = " + json + ";"
                + "window.__PATCHUP_SHARED_INTENTS__ = (window.__PATCHUP_SHARED_INTENTS__ || []).concat(items);"
                + "window.dispatchEvent(new CustomEvent('patchup:share-intent', { detail: items }));"
                + "})();";

        bridge.getWebView().post(() -> bridge.getWebView().evaluateJavascript(js, null));
    }

    private void appendUriItem(JSONArray target, Uri uri, String fallbackMime) {
        try {
            ContentResolver resolver = getContentResolver();
            String mimeType = resolver.getType(uri);
            if (mimeType == null || mimeType.isEmpty()) {
                mimeType = fallbackMime;
            }
            String fileName = resolveDisplayName(resolver, uri, mimeType);
            File cachedFile = copyUriToCache(resolver, uri, fileName);

            JSONObject item = new JSONObject();
            item.put("name", fileName);
            item.put("mimeType", mimeType);
            item.put("uri", cachedFile != null ? Uri.fromFile(cachedFile).toString() : uri.toString());
            target.put(item);
        } catch (Exception ignored) {
        }
    }

    private String resolveDisplayName(ContentResolver resolver, Uri uri, String mimeType) {
        String name = null;
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    name = cursor.getString(idx);
                }
            }
        } catch (Exception ignored) {
        }

        if (name == null || name.trim().isEmpty()) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType);
            name = "shared-" + System.currentTimeMillis() + (ext != null ? "." + ext : "");
        }
        return name.replaceAll("[/\\\\]", "_");
    }

    private File copyUriToCache(ContentResolver resolver, Uri uri, String fileName) {
        File cacheDir = new File(getCacheDir(), "shared_intents");
        if (!cacheDir.exists() && !cacheDir.mkdirs()) {
            return null;
        }
        File outFile = new File(cacheDir, System.currentTimeMillis() + "-" + fileName);
        try (InputStream in = resolver.openInputStream(uri);
             OutputStream out = new FileOutputStream(outFile)) {
            if (in == null) return null;
            byte[] buffer = new byte[16 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            out.flush();
            return outFile;
        } catch (Exception ignored) {
            return null;
        }
    }

    private Uri getParcelableExtraCompat(Intent intent, String key) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(key, Uri.class);
        }
        return intent.getParcelableExtra(key);
    }

    private List<Uri> getParcelableArrayListExtraCompat(Intent intent, String key) {
        ArrayList<Uri> result;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            result = intent.getParcelableArrayListExtra(key, Uri.class);
        } else {
            result = intent.getParcelableArrayListExtra(key);
        }
        return result != null ? result : Collections.emptyList();
    }
}
