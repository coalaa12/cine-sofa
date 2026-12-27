/* Shared speech-only filtering. Chat text and emoji remain unchanged visually. */
(function(root){
  'use strict';
  function cleanSpeechText(value,max=500){
    return String(value??'')
      .replace(/https?:\/\/\S+/gi,' ')
      .replace(/[#*0-9]\uFE0F?\u20E3/gu,' ')
      .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}]/gu,' ')
      .replace(/[\uFE0E\uFE0F\u200D\u20E3\u{E0020}-\u{E007F}]/gu,'')
      .replace(/[^\p{L}\p{M}\p{N}\s.,!?;:'"()\-–—…]/gu,' ')
      .replace(/\s+/gu,' ').trim().slice(0,max).trim();
  }
  if(typeof module==='object'&&module.exports)module.exports=cleanSpeechText;
  else root.CineVoiceSpeech=cleanSpeechText;
})(typeof globalThis==='object'?globalThis:this);
