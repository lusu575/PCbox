package com.pcbox.mobilebox;

import android.content.Context;
import android.net.DhcpInfo;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

@CapacitorPlugin(name = "PcboxDiscovery")
public class PcboxDiscoveryPlugin extends Plugin {
    private static final int PORT = 47631;
    private static final int HTTP_PORT = 47632;
    private static final String REQUEST_MAGIC = "PCBOX_DISCOVER_V1";

    @PluginMethod
    public void scan(PluginCall call) {
        int timeoutMs = Math.max(1200, Math.min(8000, call.getInt("timeoutMs", 3500)));
        new Thread(() -> scanOnWorker(call, timeoutMs), "pcbox-discovery").start();
    }

    private void scanOnWorker(PluginCall call, int timeoutMs) {
        ConcurrentHashMap<String, JSObject> devices = new ConcurrentHashMap<>();
        long deadline = System.currentTimeMillis() + timeoutMs;
        ExecutorService subnetPool = Executors.newFixedThreadPool(32);
        submitSubnetScan(subnetPool, devices);

        try (DatagramSocket socket = new DatagramSocket(null)) {
            socket.setReuseAddress(true);
            socket.setBroadcast(true);
            socket.bind(new InetSocketAddress(PORT));
            socket.setSoTimeout(250);
            sendActiveProbe(socket);

            byte[] buffer = new byte[4096];
            while (System.currentTimeMillis() < deadline) {
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                try {
                    socket.receive(packet);
                } catch (SocketTimeoutException ignored) {
                    continue;
                }
                String text = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8);
                addAdvertisement(new JSONObject(text), devices);
            }
        } catch (Exception ignored) {
            // HTTP subnet probing below remains available when a router or Android build blocks UDP.
        } finally {
            subnetPool.shutdown();
            try {
                long remaining = Math.max(0, deadline - System.currentTimeMillis());
                subnetPool.awaitTermination(remaining, TimeUnit.MILLISECONDS);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
            subnetPool.shutdownNow();
        }

        JSArray array = new JSArray();
        for (JSObject device : devices.values()) array.put(device);
        JSObject result = new JSObject();
        result.put("devices", array);
        call.resolve(result);
    }

    private void sendActiveProbe(DatagramSocket socket) {
        try {
            byte[] request = REQUEST_MAGIC.getBytes(StandardCharsets.UTF_8);
            socket.send(new DatagramPacket(request, request.length, InetAddress.getByName("255.255.255.255"), PORT));
            DhcpInfo dhcp = wifiDhcpInfo();
            if (dhcp != null && dhcp.ipAddress != 0 && dhcp.netmask != 0) {
                int broadcast = (dhcp.ipAddress & dhcp.netmask) | ~dhcp.netmask;
                InetAddress directed = ipv4FromLittleEndianInt(broadcast);
                socket.send(new DatagramPacket(request, request.length, directed, PORT));
            }
        } catch (Exception ignored) {
            // Passive UDP and HTTP probing are independent fallbacks.
        }
    }

    private void submitSubnetScan(ExecutorService pool, Map<String, JSObject> devices) {
        DhcpInfo dhcp = wifiDhcpInfo();
        if (dhcp == null || dhcp.ipAddress == 0) return;
        byte[] phone = ipv4Bytes(dhcp.ipAddress);
        String prefix = (phone[0] & 0xff) + "." + (phone[1] & 0xff) + "." + (phone[2] & 0xff) + ".";
        int ownHost = phone[3] & 0xff;
        for (int host = 1; host < 255; host++) {
            if (host == ownHost) continue;
            String address = prefix + host;
            pool.submit(() -> probeHttp(address, devices));
        }
    }

    private void probeHttp(String address, Map<String, JSObject> devices) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL("http://" + address + ":" + HTTP_PORT + "/v1/discovery").openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(220);
            connection.setReadTimeout(350);
            connection.setUseCaches(false);
            if (connection.getResponseCode() != 200) return;
            byte[] payload = readLimited(connection.getInputStream(), 8192);
            addAdvertisement(new JSONObject(new String(payload, StandardCharsets.UTF_8)), devices);
        } catch (Exception ignored) {
            // Most addresses do not host PCbox; a failed probe is expected.
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static byte[] readLimited(InputStream input, int limit) throws Exception {
        try (InputStream source = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[1024];
            int total = 0;
            int read;
            while ((read = source.read(buffer)) != -1) {
                total += read;
                if (total > limit) throw new IllegalArgumentException("Discovery response is too large");
                output.write(buffer, 0, read);
            }
            return output.toByteArray();
        }
    }

    private static void addAdvertisement(JSONObject json, Map<String, JSObject> devices) {
        if (!"PCBOX_DISCOVERY_V1".equals(json.optString("magic"))) return;
        String serverId = json.optString("serverId");
        String baseUrl = json.optString("baseUrl");
        if (serverId.isEmpty() || baseUrl.isEmpty()) return;
        try {
            JSObject item = JSObject.fromJSONObject(json);
            devices.put(serverId, item);
        } catch (Exception ignored) {
            // A malformed LAN packet must not abort the remaining discovery paths.
        }
    }

    private DhcpInfo wifiDhcpInfo() {
        WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        return wifi == null ? null : wifi.getDhcpInfo();
    }

    private static InetAddress ipv4FromLittleEndianInt(int value) throws Exception {
        return InetAddress.getByAddress(ipv4Bytes(value));
    }

    private static byte[] ipv4Bytes(int value) {
        return new byte[] {
            (byte) (value & 0xff),
            (byte) ((value >> 8) & 0xff),
            (byte) ((value >> 16) & 0xff),
            (byte) ((value >> 24) & 0xff)
        };
    }
}
