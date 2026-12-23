package vn.vozneli.spanish;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(name = "DeviceTts")
public class DeviceTtsPlugin extends Plugin {
    private static final int STARTING = 0, READY = 1, FAILED = -1;
    private static final String[] PREFERRED = { "es-MX", "es-US", "es-ES" };

    private volatile TextToSpeech tts;
    private volatile int state = STARTING;
    private final List<Runnable> waiting = new ArrayList<>();
    private final Map<String, PluginCall> speaking = new HashMap<>();
    private int seq = 0;

    private final UtteranceProgressListener progress = new UtteranceProgressListener() {
        @Override
        public void onStart(String id) {}

        @Override
        public void onDone(String id) {
            finish(id, true);
        }

        @Override
        public void onError(String id) {
            finish(id, false);
        }

        @Override
        public void onError(String id, int code) {
            finish(id, false);
        }

        @Override
        public void onStop(String id, boolean interrupted) {
            finish(id, true);
        }
    };

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), this::onInit);
    }

    private void onInit(int status) {
        TextToSpeech t = tts;
        if (status == TextToSpeech.SUCCESS && t != null) t.setOnUtteranceProgressListener(progress);
        List<Runnable> run;
        synchronized (waiting) {
            state = status == TextToSpeech.SUCCESS && t != null ? READY : FAILED;
            run = new ArrayList<>(waiting);
            waiting.clear();
        }
        for (Runnable r : run) r.run();
    }

    private void whenReady(PluginCall call, Runnable task) {
        Runnable guarded = () -> {
            if (state != READY) {
                call.reject("unavailable");
                return;
            }
            try {
                task.run();
            } catch (Exception e) {
                call.reject("tts_error");
            }
        };
        synchronized (waiting) {
            if (state == STARTING) {
                waiting.add(guarded);
                return;
            }
        }
        guarded.run();
    }

    private void finish(String id, boolean ok) {
        PluginCall call;
        synchronized (speaking) {
            call = speaking.remove(id);
        }
        if (call == null) return;
        if (ok) call.resolve();
        else call.reject("speak_failed");
    }

    private static boolean installed(Voice v) {
        Set<String> features = v.getFeatures();
        return features == null || !features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        whenReady(call, () -> {
            TextToSpeech t = tts;
            JSObject preferred = new JSObject();
            for (String lang : PREFERRED) {
                try {
                    t.setLanguage(Locale.forLanguageTag(lang));
                    Voice v = t.getVoice();
                    if (v != null && v.getLocale() != null && "es".equals(v.getLocale().getLanguage())) preferred.put(lang, v.getName());
                } catch (Exception ignored) {
                }
            }
            JSArray list = new JSArray();
            Set<Voice> voices = t.getVoices();
            if (voices != null) {
                for (Voice v : voices) {
                    if (v.getLocale() == null) continue;
                    JSObject o = new JSObject();
                    o.put("name", v.getName());
                    o.put("lang", v.getLocale().toLanguageTag());
                    o.put("network", v.isNetworkConnectionRequired());
                    o.put("installed", installed(v));
                    o.put("quality", v.getQuality());
                    list.put(o);
                }
            }
            JSObject ret = new JSObject();
            ret.put("engine", t.getDefaultEngine());
            ret.put("preferred", preferred);
            ret.put("voices", list);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void isLanguageSupported(PluginCall call) {
        whenReady(call, () -> {
            JSObject ret = new JSObject();
            ret.put("supported", tts.isLanguageAvailable(Locale.forLanguageTag(call.getString("lang", "es-MX"))) >= TextToSpeech.LANG_AVAILABLE);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        whenReady(call, () -> {
            TextToSpeech t = tts;
            String voice = call.getString("voice", "");
            if (t.setLanguage(Locale.forLanguageTag(call.getString("lang", "es-MX"))) < TextToSpeech.LANG_AVAILABLE) {
                call.reject("language_unavailable");
                return;
            }
            if (voice != null && !voice.isEmpty()) {
                boolean applied = false;
                Set<Voice> voices = t.getVoices();
                if (voices != null) {
                    for (Voice v : voices) {
                        if (voice.equals(v.getName())) {
                            applied = t.setVoice(v) == TextToSpeech.SUCCESS;
                            break;
                        }
                    }
                }
                if (!applied) {
                    call.reject("voice_unavailable");
                    return;
                }
            }
            t.setSpeechRate(call.getFloat("rate", 1f));
            t.setPitch(call.getFloat("pitch", 1f));
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, call.getFloat("volume", 1f));
            String id;
            synchronized (speaking) {
                id = "u" + (++seq);
                speaking.put(id, call);
            }
            if (t.speak(call.getString("text", ""), TextToSpeech.QUEUE_FLUSH, params, id) != TextToSpeech.SUCCESS) {
                synchronized (speaking) {
                    speaking.remove(id);
                }
                call.reject("speak_failed");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        TextToSpeech t = tts;
        if (state == READY && t != null) t.stop();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        TextToSpeech t = tts;
        if (t != null) t.shutdown();
    }
}
