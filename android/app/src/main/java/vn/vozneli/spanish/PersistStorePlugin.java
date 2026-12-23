package vn.vozneli.spanish;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.blockstore.Blockstore;
import com.google.android.gms.auth.blockstore.BlockstoreClient;
import com.google.android.gms.auth.blockstore.RetrieveBytesRequest;
import com.google.android.gms.auth.blockstore.StoreBytesData;

import java.nio.charset.StandardCharsets;
import java.util.Collections;

@CapacitorPlugin(name = "PersistStore")
public class PersistStorePlugin extends Plugin {
    private static final String PREFIX = "vn.vozneli.spanish.";
    private static final int MAX_BYTES = 4096;

    @PluginMethod
    public void save(PluginCall call) {
        String key = call.getString("key");
        String data = call.getString("data");
        if (key == null || key.isEmpty() || data == null) {
            call.reject("bad_args");
            return;
        }
        byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BYTES) {
            call.reject("too_big");
            return;
        }
        try {
            BlockstoreClient client = Blockstore.getClient(getContext());
            StoreBytesData request = new StoreBytesData.Builder().setKey(PREFIX + key).setBytes(bytes).build();
            client.storeBytes(request)
                .addOnSuccessListener(result -> call.resolve())
                .addOnFailureListener(e -> call.reject("store_failed"));
        } catch (Exception e) {
            call.reject("unavailable");
        }
    }

    @PluginMethod
    public void load(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("bad_args");
            return;
        }
        final String full = PREFIX + key;
        try {
            BlockstoreClient client = Blockstore.getClient(getContext());
            RetrieveBytesRequest request = new RetrieveBytesRequest.Builder().setKeys(Collections.singletonList(full)).build();
            client.retrieveBytes(request)
                .addOnSuccessListener(response -> {
                    JSObject ret = new JSObject();
                    if (response.getBlockstoreDataMap().containsKey(full)) {
                        ret.put("data", new String(response.getBlockstoreDataMap().get(full).getBytes(), StandardCharsets.UTF_8));
                    }
                    call.resolve(ret);
                })
                .addOnFailureListener(e -> call.reject("load_failed"));
        } catch (Exception e) {
            call.reject("unavailable");
        }
    }
}
