package online.temna.app;

import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;

final class DeviceKeystore {
    static final String ALIAS = "erp_emp_device_v1";

    private DeviceKeystore() {}

    static void ensureKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return;
        KeyPairGenerator gen = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                ALIAS,
                KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY
        )
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(false)
                .build();
        gen.initialize(spec);
        gen.generateKeyPair();
    }

    static String publicKeySpkiB64() throws Exception {
        ensureKey();
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        PublicKey publicKey = store.getCertificate(ALIAS).getPublicKey();
        return Base64.encodeToString(publicKey.getEncoded(), Base64.NO_WRAP);
    }

    static String keyId() throws Exception {
        String pub = publicKeySpkiB64();
        java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(pub.getBytes("UTF-8"));
        StringBuilder hex = new StringBuilder();
        for (byte b : digest) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    static String signPayload(String payloadUtf8) throws Exception {
        ensureKey();
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        PrivateKey privateKey = (PrivateKey) store.getKey(ALIAS, null);
        Signature signature = Signature.getInstance("SHA256withECDSA");
        signature.initSign(privateKey);
        signature.update(payloadUtf8.getBytes("UTF-8"));
        return Base64.encodeToString(signature.sign(), Base64.NO_WRAP);
    }

    static String deviceModel() {
        return Build.MANUFACTURER + " " + Build.MODEL;
    }

    static String androidVersion() {
        return Build.VERSION.RELEASE;
    }
}
