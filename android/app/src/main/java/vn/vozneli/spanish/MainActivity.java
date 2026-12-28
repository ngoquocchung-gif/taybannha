package vn.vozneli.spanish;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceIdentityPlugin.class);
        registerPlugin(DeviceTtsPlugin.class);
        registerPlugin(PersistStorePlugin.class);
        registerPlugin(AdsSwitchPlugin.class);
        registerPlugin(KeyClipboardPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
