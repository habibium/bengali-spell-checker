package com.habibium.bnspell;

import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.FrameLayout;

/** Another app with a text field. In Java, because the test APK has no Kotlin library of its own. */
public class HostActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        setContentView(root);
        String html = getIntent().getStringExtra("html");
        if (html != null) {
            WebView web = new WebView(this);
            web.getSettings().setJavaScriptEnabled(true);
            web.loadDataWithBaseURL("https://example.com", html, "text/html", "utf-8", null);
            root.addView(web);
            return;
        }
        EditText field = new EditText(this);
        field.setText(getIntent().getStringExtra("text"));
        field.setInputType(InputType.TYPE_CLASS_TEXT | getIntent().getIntExtra("type", InputType.TYPE_TEXT_FLAG_MULTI_LINE));
        root.addView(field, new FrameLayout.LayoutParams(-1, -2));
    }
}
