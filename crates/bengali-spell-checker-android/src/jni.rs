//! Exports for `com.habibium.bnspell.NativeChecker`. `with_env` catches panics and `resolve` rethrows them in Java.

use jni::errors::{Error, ThrowRuntimeExAndDefault};
use jni::objects::{JCharArray, JClass, JIntArray, JObjectArray, JString};
use jni::sys::{jboolean, jint};
use jni::{Env, EnvUnowned, jni_mangle};

use crate::{Checker, shared};

fn checker() -> Result<&'static Checker, Error> {
    shared().map_err(Error::ParseFailed)
}

/// Text crosses as UTF-16, not as a `String`: `TextView` can cut a surrogate pair in half,
/// and the lossy conversion keeps each half one unit long, so offsets stay right.
fn text(env: &Env, chars: &JCharArray) -> Result<String, Error> {
    let mut units = vec![0; chars.len(env)?];
    chars.get_region(env, 0, &mut units)?;
    Ok(String::from_utf16_lossy(&units))
}

#[jni_mangle("com.habibium.bnspell.NativeChecker")]
pub extern "system" fn load<'local>(mut env: EnvUnowned<'local>, _class: JClass<'local>) {
    env.with_env(|_| checker().map(drop))
        .resolve::<ThrowRuntimeExAndDefault>()
}

/// `[start, end, misspelled, …]`
#[jni_mangle("com.habibium.bnspell.NativeChecker")]
pub extern "system" fn check<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    chars: JCharArray<'local>,
    strict: jboolean,
) -> JIntArray<'local> {
    env.with_env(|env| -> Result<_, Error> {
        let flat: Vec<jint> = checker()?
            .check(&text(env, &chars)?, strict)
            .iter()
            .flat_map(|span| {
                [
                    span.start as jint,
                    span.end as jint,
                    jint::from(span.misspelled),
                ]
            })
            .collect();
        let array = env.new_int_array(flat.len())?;
        array.set_region(env, 0, &flat)?;
        Ok(array)
    })
    .resolve::<ThrowRuntimeExAndDefault>()
}

#[jni_mangle("com.habibium.bnspell.NativeChecker")]
pub extern "system" fn suggest<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    word: JCharArray<'local>,
    limit: jint,
    strict: jboolean,
) -> JObjectArray<'local, JString<'local>> {
    env.with_env(|env| -> Result<_, Error> {
        let limit = usize::try_from(limit).unwrap_or(0);
        let words = checker()?.suggest(&text(env, &word)?, limit, strict);
        let array = JObjectArray::<JString>::new(env, words.len(), JString::null())?;
        for (index, word) in words.iter().enumerate() {
            let word = env.new_string(word)?;
            array.set_element(env, index, &word)?;
        }
        Ok(array)
    })
    .resolve::<ThrowRuntimeExAndDefault>()
}

#[jni_mangle("com.habibium.bnspell.NativeChecker")]
pub extern "system" fn set_personal_words<'local>(
    mut env: EnvUnowned<'local>,
    _class: JClass<'local>,
    words: JCharArray<'local>,
) {
    env.with_env(|env| -> Result<_, Error> {
        checker()?.set_personal_words(&text(env, &words)?);
        Ok(())
    })
    .resolve::<ThrowRuntimeExAndDefault>()
}
