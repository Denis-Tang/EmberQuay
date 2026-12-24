package io.github.denistang.emberquay;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Serves synced Vite bundle files from {@code assets/web/} under the secure origin
 * {@code https://appassets.androidplatform.net/} and enforces strict path sanitization
 * and navigation origin allowlisting.
 */
public class WebAssetHandler {
    public static final String APP_HOST = "appassets.androidplatform.net";
    public static final String APP_ORIGIN = "https://" + APP_HOST;
    public static final String APP_ENTRY_URL = APP_ORIGIN + "/";
    private static final String ASSET_ROOT = "web/";

    private final AssetManager assetManager;

    public WebAssetHandler(AssetManager assetManager) {
        this.assetManager = assetManager;
    }

    /**
     * Normalizes {@code "/"} to {@code "index.html"} and returns a clean relative asset path
     * inside {@code assets/web/}, or {@code null} for any traversal, encoded separator,
     * null byte, control character, colon/scheme injection, query/fragment, or path anomaly.
     */
    public static String sanitizeAssetPath(String rawPath) {
        if (rawPath == null || !rawPath.startsWith("/")) {
            return null;
        }
        if (hasForbiddenRawChars(rawPath) || rawPath.contains("..")) {
            return null;
        }
        String lower = rawPath.toLowerCase(Locale.ROOT);
        if (lower.contains("%00")
                || lower.contains("%2e")
                || lower.contains("%2f")
                || lower.contains("%5c")
                || lower.contains("%3a")
                || lower.contains("%25")) {
            return null;
        }

        String decoded = decodePercentUtf8(rawPath);
        if (decoded == null) {
            return null;
        }
        if (hasForbiddenRawChars(decoded) || decoded.contains("..")) {
            return null;
        }
        if ("/".equals(decoded)) {
            return "index.html";
        }
        if (decoded.startsWith("//") || decoded.endsWith("/")) {
            return null;
        }

        String[] segments = decoded.substring(1).split("/", -1);
        if (segments.length == 0) {
            return null;
        }
        for (String segment : segments) {
            if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) {
                return null;
            }
        }
        return String.join("/", segments);
    }

    private static boolean hasForbiddenRawChars(String value) {
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch == '\0'
                    || ch <= 0x1f
                    || ch == 0x7f
                    || ch == '\\'
                    || ch == ':'
                    || ch == '?'
                    || ch == '#') {
                return true;
            }
        }
        return false;
    }

    /**
     * Strict RFC 3986 percent-decoding into UTF-8 (matches JS {@code decodeURIComponent},
     * preserving {@code '+'} literally and failing closed on malformed hex or UTF-8).
     */
    private static String decodePercentUtf8(String input) {
        int n = input.length();
        StringBuilder out = new StringBuilder(n);
        CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        ByteArrayOutputStream pending = new ByteArrayOutputStream();

        int i = 0;
        while (i < n) {
            char ch = input.charAt(i);
            if (ch == '%') {
                if (i + 2 >= n) {
                    return null;
                }
                int hi = hexValue(input.charAt(i + 1));
                int lo = hexValue(input.charAt(i + 2));
                if (hi < 0 || lo < 0) {
                    return null;
                }
                pending.write((hi << 4) | lo);
                i += 3;
            } else {
                if (pending.size() > 0) {
                    if (!flushUtf8(pending, decoder, out)) {
                        return null;
                    }
                }
                out.append(ch);
                i += 1;
            }
        }
        if (pending.size() > 0) {
            if (!flushUtf8(pending, decoder, out)) {
                return null;
            }
        }
        return out.toString();
    }

    private static boolean flushUtf8(
            ByteArrayOutputStream pending,
            CharsetDecoder decoder,
            StringBuilder out) {
        try {
            decoder.reset();
            CharBuffer decoded = decoder.decode(ByteBuffer.wrap(pending.toByteArray()));
            out.append(decoded);
            pending.reset();
            return true;
        } catch (CharacterCodingException e) {
            return false;
        }
    }

    private static int hexValue(char ch) {
        if (ch >= '0' && ch <= '9') {
            return ch - '0';
        }
        if (ch >= 'a' && ch <= 'f') {
            return 10 + (ch - 'a');
        }
        if (ch >= 'A' && ch <= 'F') {
            return 10 + (ch - 'A');
        }
        return -1;
    }

    /**
     * Strict navigation allowlist matching {@code isAllowedAndroidOrigin} in
     * {@code scripts/gate-android.mjs}:
     * <ul>
     *   <li>{@code https://appassets.androidplatform.net/...} (default HTTPS port only)</li>
     *   <li>{@code http://} to private RFC1918 IPv4 ({@code 10/8}, {@code 172.16/12},
     *       {@code 192.168/16}) or loopback ({@code 127/8}, {@code localhost}, {@code [::1]})</li>
     * </ul>
     */
    public static boolean isAllowedOrigin(String urlString) {
        if (urlString == null) {
            return false;
        }
        String raw = urlString.trim();
        if (raw.isEmpty()) {
            return false;
        }
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (Character.isWhitespace(ch) || ch <= 0x1f || ch == 0x7f) {
                return false;
            }
        }

        String lower = raw.toLowerCase(Locale.ROOT);
        String scheme;
        int authorityStart;
        if (lower.startsWith("https://")) {
            scheme = "https";
            authorityStart = 8;
        } else if (lower.startsWith("http://")) {
            scheme = "http";
            authorityStart = 7;
        } else {
            return false;
        }

        int authorityEnd = raw.length();
        for (int i = authorityStart; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch == '/' || ch == '?' || ch == '#') {
                authorityEnd = i;
                break;
            }
        }
        if (authorityEnd <= authorityStart) {
            return false;
        }
        String rawAuthority = raw.substring(authorityStart, authorityEnd);
        if (rawAuthority.indexOf('@') >= 0 || rawAuthority.indexOf('\\') >= 0) {
            return false;
        }

        String rawHost;
        String rawPort = "";
        if (rawAuthority.startsWith("[")) {
            int closeIdx = rawAuthority.indexOf(']');
            if (closeIdx < 0) {
                return false;
            }
            rawHost = rawAuthority.substring(0, closeIdx + 1).toLowerCase(Locale.ROOT);
            String rest = rawAuthority.substring(closeIdx + 1);
            if (!rest.isEmpty()) {
                if (!rest.startsWith(":")) {
                    return false;
                }
                rawPort = rest.substring(1);
            }
        } else {
            int colonIdx = rawAuthority.indexOf(':');
            if (colonIdx >= 0) {
                rawHost = rawAuthority.substring(0, colonIdx).toLowerCase(Locale.ROOT);
                rawPort = rawAuthority.substring(colonIdx + 1);
            } else {
                rawHost = rawAuthority.toLowerCase(Locale.ROOT);
            }
        }

        if (rawHost.isEmpty()) {
            return false;
        }

        int portNum = -1;
        if (!rawPort.isEmpty()) {
            for (int i = 0; i < rawPort.length(); i++) {
                char ch = rawPort.charAt(i);
                if (ch < '0' || ch > '9') {
                    return false;
                }
            }
            if (rawPort.length() > 9) {
                return false;
            }
            long parsed = Long.parseLong(rawPort);
            if (parsed < 1 || parsed > 65535) {
                return false;
            }
            portNum = (int) parsed;
        }

        if ("https".equals(scheme)) {
            if (!APP_HOST.equals(rawHost)) {
                return false;
            }
            return rawPort.isEmpty() || portNum == 443;
        }

        if ("http".equals(scheme)) {
            if ("localhost".equals(rawHost) || "[::1]".equals(rawHost)) {
                return true;
            }
            return isPrivateOrLoopbackIPv4(rawHost);
        }

        return false;
    }

    /**
     * Strictly validates a canonical dotted-decimal IPv4 address (no octal/leading zeros)
     * in RFC1918 private or loopback ranges.
     */
    public static boolean isPrivateOrLoopbackIPv4(String host) {
        if (host == null || host.isEmpty()) {
            return false;
        }
        String[] parts = host.split("\\.", -1);
        if (parts.length != 4) {
            return false;
        }
        int[] octets = new int[4];
        for (int i = 0; i < 4; i++) {
            String part = parts[i];
            if (part.isEmpty() || part.length() > 3) {
                return false;
            }
            if (part.length() > 1 && part.charAt(0) == '0') {
                return false;
            }
            for (int j = 0; j < part.length(); j++) {
                char ch = part.charAt(j);
                if (ch < '0' || ch > '9') {
                    return false;
                }
            }
            int value = Integer.parseInt(part);
            if (value < 0 || value > 255) {
                return false;
            }
            octets[i] = value;
        }
        int a = octets[0];
        int b = octets[1];
        return a == 10
                || a == 127
                || (a == 172 && b >= 16 && b <= 31)
                || (a == 192 && b == 168);
    }

    /**
     * Maps asset file extensions to MIME types required by Ember Quay's Vite bundle.
     */
    public static String mimeTypeForPath(String path) {
        if (path == null || path.isEmpty()) {
            return "application/octet-stream";
        }
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) {
            return "text/html";
        }
        if (lower.endsWith(".js")) {
            return "application/javascript";
        }
        if (lower.endsWith(".mjs")) {
            return "application/javascript";
        }
        if (lower.endsWith(".css")) {
            return "text/css";
        }
        if (lower.endsWith(".json")) {
            return "application/json";
        }
        if (lower.endsWith(".svg")) {
            return "image/svg+xml";
        }
        if (lower.endsWith(".png")) {
            return "image/png";
        }
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            return "image/jpeg";
        }
        if (lower.endsWith(".webp")) {
            return "image/webp";
        }
        if (lower.endsWith(".wav")) {
            return "audio/wav";
        }
        if (lower.endsWith(".wasm")) {
            return "application/wasm";
        }
        if (lower.endsWith(".txt")) {
            return "text/plain";
        }
        if (lower.endsWith(".ico")) {
            return "image/x-icon";
        }
        return "application/octet-stream";
    }

    private static boolean isTextMime(String mimeType) {
        return mimeType.startsWith("text/")
                || "application/javascript".equals(mimeType)
                || "application/json".equals(mimeType)
                || "image/svg+xml".equals(mimeType);
    }

    public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
        if (request == null || request.getUrl() == null) {
            return null;
        }
        Uri uri = request.getUrl();
        String scheme = uri.getScheme();
        if (scheme == null) {
            return emptyResponse(403, "Forbidden");
        }
        String lowerScheme = scheme.toLowerCase(Locale.ROOT);
        if ("data".equals(lowerScheme) || "blob".equals(lowerScheme)) {
            return null;
        }

        String host = uri.getHost();
        int port = uri.getPort();
        if ("https".equals(lowerScheme)
                && APP_HOST.equalsIgnoreCase(host)
                && (port == -1 || port == 443)) {
            String rawPath = uri.getEncodedPath();
            if (rawPath == null || rawPath.isEmpty()) {
                rawPath = "/";
            }
            String sanitized = sanitizeAssetPath(rawPath);
            if (sanitized == null) {
                return emptyResponse(403, "Forbidden");
            }
            try {
                InputStream stream = assetManager.open(ASSET_ROOT + sanitized);
                String mime = mimeTypeForPath(sanitized);
                String encoding = isTextMime(mime) ? "UTF-8" : null;
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-cache");
                headers.put("X-Content-Type-Options", "nosniff");
                return new WebResourceResponse(mime, encoding, 200, "OK", headers, stream);
            } catch (IOException e) {
                return emptyResponse(404, "Not Found");
            }
        }

        if (isAllowedOrigin(uri.toString())) {
            return null;
        }
        return emptyResponse(403, "Forbidden");
    }

    private static WebResourceResponse emptyResponse(int statusCode, String reason) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        return new WebResourceResponse(
                "text/plain",
                "UTF-8",
                statusCode,
                reason,
                headers,
                new ByteArrayInputStream(new byte[0]));
    }
}
