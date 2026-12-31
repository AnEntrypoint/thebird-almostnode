import * as $ from "../../py/rt.js";
export const __name__ = "freefall.audio";
export let __all__, __getattr__, __dir__;
__all__ = ["EnergyVAD", "FakeSTT", "VoiceEvent", "VoicePipeline", "make_stt", "mic_chunks", "read_wav", "rms_dbfs", "wav_chunks", "write_wav"];
export const $set = (name, value) => {
  switch (name) {
    case "__all__": __all__ = value; break;
    case "__getattr__": __getattr__ = value; break;
    case "__dir__": __dir__ = value; break;
    default: throw new $.AttributeError(name);
  }
};
