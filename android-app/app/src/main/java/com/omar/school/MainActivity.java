package com.omar.school;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import java.util.Locale;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.widget.FrameLayout;
import android.view.MotionEvent;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String HOME = "https://dodydiaa2013-stack.github.io/omar-bin-elkhatab-school/";
    private WebView webView;
    private ProgressBar progress;
    private ValueCallback<Uri[]> uploadCallback;
    private static final int FILE_CHOOSER = 41;
    private float swipeStartY;
    private boolean swipeEligible;
    private static final int AUDIO_PERMISSION_REQUEST = 72;
    private PermissionRequest pendingAudioRequest;
    private TextToSpeech textToSpeech;
    private View fullscreenView;
    private FrameLayout fullscreenContainer;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private int previousSystemUiVisibility;
    private boolean textToSpeechReady;
    private boolean textToSpeechInitialized;
    private String pendingSpeechText;
    private String pendingSpeechId;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(0xFF123B63);
        getWindow().setNavigationBarColor(0xFF123B63);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xFFFFFFFF);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setIndeterminate(false);
        root.addView(progress, new LinearLayout.LayoutParams(-1, dp(3)));

        TextView refreshButton = new TextView(this);
        refreshButton.setText("↻  تحديث الصفحة");
        refreshButton.setTextColor(0xFFFFFFFF);
        refreshButton.setTextSize(16);
        refreshButton.setGravity(android.view.Gravity.CENTER);
        refreshButton.setTypeface(null, android.graphics.Typeface.BOLD);
        refreshButton.setBackgroundColor(0xFF123B63);
        refreshButton.setClickable(true);
        refreshButton.setFocusable(true);
        refreshButton.setOnClickListener(v -> {
            if (webView != null) {
                progress.setVisibility(View.VISIBLE);
                webView.reload();
            }
        });
        root.addView(refreshButton, new LinearLayout.LayoutParams(-1, dp(46)));

        webView = new WebView(this);
        root.addView(webView, new LinearLayout.LayoutParams(-1, 0, 1));
        webView.setOnTouchListener((view, event) -> {
            switch (event.getAction()) {
                case MotionEvent.ACTION_DOWN:
                    swipeStartY = event.getY();
                    swipeEligible = webView.getScrollY() <= 0;
                    break;
                case MotionEvent.ACTION_UP:
                    float distance = event.getY() - swipeStartY;
                    if (swipeEligible && distance > dp(90) && webView.getScrollY() <= 0) {
                        progress.setVisibility(View.VISIBLE);
                        webView.reload();
                    }
                    swipeEligible = false;
                    break;
                case MotionEvent.ACTION_CANCEL:
                    swipeEligible = false;
                    break;
            }
            return false;
        });
        setContentView(root);

        textToSpeech = new TextToSpeech(this, status -> {
            textToSpeechInitialized = true;
            if (status == TextToSpeech.SUCCESS) {
                int languageStatus = textToSpeech.setLanguage(new Locale("ar", "EG"));
                if (languageStatus == TextToSpeech.LANG_MISSING_DATA || languageStatus == TextToSpeech.LANG_NOT_SUPPORTED) {
                    languageStatus = textToSpeech.setLanguage(new Locale("ar"));
                }
                textToSpeechReady = languageStatus >= TextToSpeech.LANG_AVAILABLE;
                textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) { }

                    @Override public void onDone(String utteranceId) {
                        notifySpeechFinished(utteranceId, false);
                    }

                    @Override public void onError(String utteranceId) {
                        notifySpeechFinished(utteranceId, true);
                    }

                    @Override public void onError(String utteranceId, int errorCode) {
                        notifySpeechFinished(utteranceId, true);
                    }
                });
            } else {
                textToSpeechReady = false;
            }

            if (pendingSpeechText != null) {
                String queuedText = pendingSpeechText;
                String queuedId = pendingSpeechId;
                pendingSpeechText = null;
                pendingSpeechId = null;
                if (textToSpeechReady) speakNative(queuedText, queuedId);
                else notifySpeechFinished(queuedId, true);
            }
        });

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new SchoolSpeechBridge(), "AndroidSchoolTTS");
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && url.startsWith(HOME)) {
                    view.evaluateJavascript(
                        "(function(){try{" +
                        "if(window.__schoolNativeTtsInstalled)return;" +
                        "window.__schoolNativeTtsInstalled=true;" +
                        "if(!window.SpeechSynthesisUtterance){window.SpeechSynthesisUtterance=function(text){this.text=String(text||'');this.lang='ar-EG';this.rate=1;this.pitch=1;};}" +
                        "var synth=window.speechSynthesis||{};" +
                        "var activeUtterance=null;var speechId=0;" +
                        "synth.speak=function(u){var id='school-native-'+(++speechId);activeUtterance=u;u.__schoolNativeId=id;if(window.AndroidSchoolTTS)AndroidSchoolTTS.speak(String(u&&u.text||''),id);else window.__schoolNativeTtsFinish(id,true);};" +
                        "synth.cancel=function(){var u=activeUtterance;activeUtterance=null;if(window.AndroidSchoolTTS)AndroidSchoolTTS.stop();if(u&&typeof u.onend==='function')u.onend({type:'end'});};" +
                        "synth.getVoices=function(){return [];};" +
                        "window.__schoolNativeTtsFinish=function(id,failed){var u=activeUtterance;if(!u||u.__schoolNativeId!==id)return;activeUtterance=null;var event={type:failed?'error':'end',error:failed?'synthesis-failed':undefined};var handler=failed?u.onerror:u.onend;if(typeof handler==='function')handler(event);};" +
                        "if(!window.speechSynthesis)Object.defineProperty(window,'speechSynthesis',{value:synth,configurable:true});" +
                        "}catch(e){}})();", null);
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(url);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                previousSystemUiVisibility = getWindow().getDecorView().getSystemUiVisibility();

                ViewGroup decor = (ViewGroup) getWindow().getDecorView();
                fullscreenContainer = new FrameLayout(MainActivity.this);
                fullscreenContainer.setBackgroundColor(0xFF000000);
                if (view.getParent() instanceof ViewGroup) {
                    ((ViewGroup) view.getParent()).removeView(view);
                }
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(-1, -1));
                decor.addView(fullscreenContainer, new ViewGroup.LayoutParams(-1, -1));

                getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                );
            }

            @Override public void onHideCustomView() {
                exitFullscreen(false);
            }

            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    Uri origin = request.getOrigin();
                    String host = origin == null ? "" : origin.getHost();
                    boolean schoolOrigin = "dodydiaa2013-stack.github.io".equalsIgnoreCase(host);
                    boolean audioOnly = true;
                    for (String resource : request.getResources()) {
                        if (!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                            audioOnly = false;
                            break;
                        }
                    }
                    if (!schoolOrigin || !audioOnly) {
                        request.deny();
                        return;
                    }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        if (pendingAudioRequest != null) pendingAudioRequest.deny();
                        pendingAudioRequest = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, AUDIO_PERMISSION_REQUEST);
                    }
                });
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingAudioRequest == request) pendingAudioRequest = null;
            }
            @Override public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value >= 100 ? View.GONE : View.VISIBLE);
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (uploadCallback != null) uploadCallback.onReceiveValue(null);
                uploadCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER);
                    return true;
                } catch (ActivityNotFoundException e) {
                    uploadCallback = null;
                    return false;
                }
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                request.setMimeType(mimeType);
                request.addRequestHeader("User-Agent", userAgent);
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) request.addRequestHeader("Cookie", cookies);
                request.setTitle("تنزيل ملف المدرسة");
                request.setDescription("جارٍ تنزيل الملف");
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "school-" + System.currentTimeMillis());
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
                Toast.makeText(this, "بدأ تنزيل الملف", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "تعذر تنزيل الملف", Toast.LENGTH_SHORT).show();
            }
        });

        if (savedInstanceState != null) webView.restoreState(savedInstanceState);
        else webView.loadUrl(HOME);
    }

    private final class SchoolSpeechBridge {
        @JavascriptInterface public void speak(String text, String utteranceId) {
            runOnUiThread(() -> {
                if (text == null || text.trim().isEmpty() || utteranceId == null) {
                    notifySpeechFinished(utteranceId, true);
                    return;
                }
                if (textToSpeech == null || !textToSpeechInitialized) {
                    pendingSpeechText = text;
                    pendingSpeechId = utteranceId;
                    return;
                }
                if (!textToSpeechReady) {
                    Toast.makeText(MainActivity.this, "تعذر تشغيل الصوت العربي. تحقق من تثبيت بيانات تحويل النص إلى كلام في أندرويد.", Toast.LENGTH_LONG).show();
                    notifySpeechFinished(utteranceId, true);
                    return;
                }
                speakNative(text, utteranceId);
            });
        }

        @JavascriptInterface public void stop() {
            runOnUiThread(() -> {
                pendingSpeechText = null;
                pendingSpeechId = null;
                if (textToSpeech != null) textToSpeech.stop();
            });
        }
    }

    private void speakNative(String text, String utteranceId) {
        if (textToSpeech == null || !textToSpeechReady || utteranceId == null) {
            notifySpeechFinished(utteranceId, true);
            return;
        }
        textToSpeech.setSpeechRate(0.95f);
        int result = textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
        if (result == TextToSpeech.ERROR) notifySpeechFinished(utteranceId, true);
    }

    private void notifySpeechFinished(String utteranceId, boolean failed) {
        if (webView == null || utteranceId == null) return;
        final String safeId = utteranceId.replace("\\", "\\\\").replace("'", "\\'");
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                    "if(window.__schoolNativeTtsFinish)window.__schoolNativeTtsFinish('" + safeId + "'," + failed + ");",
                    null
                );
            }
        });
    }

    private boolean handleUrl(String value) {
        Uri uri = Uri.parse(value);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "لا يوجد تطبيق لفتح هذا الرابط", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == AUDIO_PERMISSION_REQUEST && pendingAudioRequest != null) {
            PermissionRequest request = pendingAudioRequest;
            pendingAudioRequest = null;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            } else {
                request.deny();
                Toast.makeText(this, "يلزم السماح بالميكروفون لاستخدام المساعد الصوتي", Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER && uploadCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            uploadCallback.onReceiveValue(results);
            uploadCallback = null;
        }
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    private void exitFullscreen(boolean notifyWebView) {
        if (fullscreenView == null && fullscreenContainer == null) return;

        if (fullscreenView != null && fullscreenView.getParent() instanceof ViewGroup) {
            ((ViewGroup) fullscreenView.getParent()).removeView(fullscreenView);
        }
        if (fullscreenContainer != null) {
            ViewParent parent = fullscreenContainer.getParent();
            if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(fullscreenContainer);
            fullscreenContainer = null;
        }
        fullscreenView = null;

        getWindow().getDecorView().setSystemUiVisibility(previousSystemUiVisibility);
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        if (notifyWebView && callback != null) callback.onCustomViewHidden();
    }

    @Override public void onBackPressed() {
        if (fullscreenView != null) {
            exitFullscreen(true);
            return;
        }
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (uploadCallback != null) uploadCallback.onReceiveValue(null);
        if (pendingAudioRequest != null) { pendingAudioRequest.deny(); pendingAudioRequest = null; }
        exitFullscreen(false);
        if (webView != null) { webView.stopLoading(); webView.destroy(); }
        if (textToSpeech != null) { textToSpeech.stop(); textToSpeech.shutdown(); textToSpeech = null; }
        super.onDestroy();
    }

    private int dp(int value) { return (int)(value * getResources().getDisplayMetrics().density + 0.5f); }
}
