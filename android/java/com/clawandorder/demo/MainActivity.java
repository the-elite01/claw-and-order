package com.clawandorder.demo;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.AtomicFile;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Shows the same pages as the computer app and gives them what main.js gives them there: loading and saving the data
 * file, saving other files, and printing. web/bridge.js is the other half.
 * No lambdas in here: the build uses dx, which can't turn them into code Android runs.
 */
public class MainActivity extends Activity {
  // The pages come from inside the app. A made-up https address gives them normal web storage; it is never looked up.
  static final String HOST = "app.clawandorder.invalid", HOME = "https://" + HOST + "/index.html";
  static final int SAVE = 1, PICK = 2;

  WebView web;
  ValueCallback<Uri[]> picking;
  byte[] savingBytes;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setUseWideViewPort(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    web.setBackgroundColor(getColor(R.color.page));
    web.addJavascriptInterface(new Bridge(), "Android");
    web.setWebViewClient(new Pages());
    web.setWebChromeClient(new Picker());
    setContentView(web);
    web.loadUrl(HOME);
  }

  @Override protected void onDestroy() {
    web.destroy();
    super.onDestroy();
  }

  // Back closes what's open in the page first, and leaves the app only from the first tab.
  @Override public void onBackPressed() {
    web.evaluateJavascript("window.phoneBack ? phoneBack() : false", new ValueCallback<String>() {
      @Override public void onReceiveValue(String handled) { if (!"true".equals(handled)) moveTaskToBack(true); }
    });
  }

  @Override protected void onActivityResult(int request, int result, Intent data) {
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (request == PICK && picking != null) {
      ValueCallback<Uri[]> cb = picking;
      picking = null;
      cb.onReceiveValue(uri == null ? null : new Uri[] { uri });
    }
    if (request == SAVE) {
      byte[] bytes = savingBytes;
      savingBytes = null;
      if (uri == null) { saved(false, null); return; }
      if (bytes == null) { saved(false, "Android closed the app while you were picking a place. Please try again."); return; }
      try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
        out.write(bytes);
        out.flush();
      } catch (Exception e) { saved(false, String.valueOf(e.getMessage())); return; }
      saved(true, null);
    }
  }

  void saved(boolean ok, String error) {
    web.evaluateJavascript("fileSaved(" + ok + "," + (error == null ? "null" : JSONObject.quote(error)) + ")", null);
  }

  /** Serves the app's own files to the page, and nothing else. */
  class Pages extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      if (!HOST.equals(r.getUrl().getHost())) return null;
      String path = r.getUrl().getPath().substring(1);
      try { return new WebResourceResponse(type(path), path.endsWith(".woff2") || path.endsWith(".png") ? null : "utf-8", getAssets().open(path)); }
      catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0])); }
    }

    // Links out open in the phone's browser.
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      if (HOST.equals(r.getUrl().getHost())) return false;
      if ("https".equals(r.getUrl().getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { /* no browser */ }
      return true;
    }
  }

  static String type(String path) {
    if (path.endsWith(".html")) return "text/html";
    if (path.endsWith(".js")) return "text/javascript";
    if (path.endsWith(".css")) return "text/css";
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".woff2")) return "font/woff2";
    return "application/octet-stream";
  }

  class Picker extends WebChromeClient {
    @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
      if (picking != null) picking.onReceiveValue(null);
      picking = cb;
      String[] accept = p.getAcceptTypes();
      // Only pictures are filtered. Phones often don't know what type a spreadsheet or backup is, and would grey it out.
      boolean pictures = accept.length > 0 && accept[0].startsWith("image/");
      Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(pictures ? "image/*" : "*/*");
      try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picking = null; return false; }
      return true;
    }
  }

  AtomicFile dataFile() { return new AtomicFile(new File(getFilesDir(), "inventory.json")); }

  /** Called from the page, on a background thread. */
  class Bridge {
    @JavascriptInterface public String load() throws IOException {
      try { return new String(dataFile().readFully(), StandardCharsets.UTF_8); } catch (FileNotFoundException e) { return ""; }
    }

    // Returns an error message, or "" when saved.
    @JavascriptInterface public String save(String text) {
      AtomicFile f = dataFile();
      FileOutputStream out = null;
      try {
        out = f.startWrite();
        out.write(text.getBytes(StandardCharsets.UTF_8));
        f.finishWrite(out);
        return "";
      } catch (IOException e) {
        if (out != null) f.failWrite(out);
        return String.valueOf(e.getMessage());
      }
    }

    // Asks where to save. The answer comes back through fileSaved() in bridge.js.
    @JavascriptInterface public void saveFile(final String name, final String mime, final String base64) {
      runOnUiThread(new Runnable() {
        @Override public void run() {
          savingBytes = Base64.decode(base64, Base64.DEFAULT);
          Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name);
          try { startActivityForResult(i, SAVE); } catch (ActivityNotFoundException e) { savingBytes = null; saved(false, "This phone has no app for saving files."); }
        }
      });
    }

    // Android's print screen, which can also save a PDF.
    @JavascriptInterface public void print(final String name) {
      runOnUiThread(new Runnable() {
        @Override public void run() {
          PrintAttributes page = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build();
          ((PrintManager) getSystemService(Context.PRINT_SERVICE)).print(name, web.createPrintDocumentAdapter(name), page);
        }
      });
    }
  }
}
