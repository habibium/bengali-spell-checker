package com.habibium.bnspell

import android.content.Context
import android.util.AttributeSet
import androidx.core.widget.NestedScrollView

class MaxHeightScrollView(context: Context, attributes: AttributeSet?) : NestedScrollView(context, attributes) {
    var maxHeight = Int.MAX_VALUE shr 2

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) =
        super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(maxHeight, MeasureSpec.AT_MOST))
}
