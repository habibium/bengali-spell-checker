package com.habibium.bnspell

import android.content.Context
import android.util.AttributeSet
import android.view.MotionEvent
import android.widget.LinearLayout

/** Shows controls as a picture. */
class Untouchable(context: Context, attributes: AttributeSet?) : LinearLayout(context, attributes) {
    init {
        descendantFocusability = FOCUS_BLOCK_DESCENDANTS
    }

    override fun onInterceptTouchEvent(event: MotionEvent) = true
}
