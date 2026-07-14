package com.pcbox.mobilebox;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PcboxDiscoveryPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
