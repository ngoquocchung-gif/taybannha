package vn.vozneli.spanish;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "KeyClipboard")
public class KeyClipboardPlugin extends Plugin {

    private static final Pattern KEY = Pattern.compile("AIza[0-9A-Za-z_\\-]{30,}|AQ\\.[0-9A-Za-z_\\-.]{20,}");

    @PluginMethod
    public void read(PluginCall call) {
        String key = "";
        try {
            ClipboardManager manager = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            ClipData clip = manager == null ? null : manager.getPrimaryClip();
            if (clip != null && clip.getItemCount() > 0) {
                CharSequence text = clip.getItemAt(0).coerceToText(getContext());
                Matcher found = KEY.matcher(text == null ? "" : text);
                if (found.find()) key = found.group();
            }
        } catch (Exception ignored) {
        }
        JSObject ret = new JSObject();
        ret.put("text", key);
        call.resolve(ret);
    }
}
