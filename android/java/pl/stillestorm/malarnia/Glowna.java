package pl.stillestorm.malarnia;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Strona Malarni z zasobów aplikacji. Stały adres bazowy, żeby zapisane prace przetrwały aktualizacje. */
public class Glowna extends Activity {
    private static final String ADRES = "https://malarnia.invalid/";
    private WebView widok;
    private ValueCallback<Uri[]> wybor;

    @Override
    protected void onCreate(Bundle stan) {
        super.onCreate(stan);
        widok = new WebView(this);
        WebSettings u = widok.getSettings();
        u.setJavaScriptEnabled(true);
        u.setDomStorageEnabled(true);
        u.setTextZoom(100);
        widok.addJavascriptInterface(this, "Aplikacja");
        widok.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true; // aplikacja nigdzie nie przechodzi
            }
        });
        widok.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> odpowiedz, FileChooserParams p) {
                if (wybor != null) wybor.onReceiveValue(null);
                wybor = odpowiedz;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                startActivityForResult(i, 1);
                return true;
            }
        });
        setContentView(widok);
        widok.loadDataWithBaseURL(ADRES, strona(), "text/html", "utf-8", null);
    }

    private String strona() {
        try (InputStream in = getAssets().open("malarnia.html")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** „Zapisz kopię do pliku”: własny folder w Dokumentach. */
    @JavascriptInterface
    public void zapisz(String nazwa, String tresc) {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, nazwa);
        v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
        v.put(MediaStore.Files.FileColumns.RELATIVE_PATH, Environment.DIRECTORY_DOCUMENTS + "/MalarniaBAU");
        String wynik = "Zapisane w Dokumenty/MalarniaBAU: " + nazwa;
        try {
            Uri uri = getContentResolver().insert(MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                out.write(tresc.getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException | RuntimeException e) {
            wynik = "Nie udało się zapisać pliku";
        }
        String komunikat = wynik;
        runOnUiThread(() -> Toast.makeText(this, komunikat, Toast.LENGTH_LONG).show());
    }

    @Override
    protected void onActivityResult(int kod, int wynik, Intent dane) {
        if (kod == 1 && wybor != null) {
            wybor.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(wynik, dane));
            wybor = null;
        }
    }

    @Override
    public void onBackPressed() { // „wstecz” zamyka menu, a dopiero potem aplikację
        widok.evaluateJavascript("(()=>{const m=document.getElementById('menu');if(m.style.display!=='block')return false;m.style.display='none';return true})()",
            zamknal -> { if (!"true".equals(zamknal)) finish(); });
    }
}
