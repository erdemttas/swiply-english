import type { PlaybackPreferences } from './playbackPreferences';

export function reelPlayerHtml(videoId: string, start: number, end: number | undefined, origin: string, layout: PlaybackPreferences['layout'], initialActive = false) {
  const config = JSON.stringify({ videoId, start, end, origin, layout, initialActive }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><style>
    html,body,#stage{margin:0;width:100%;height:100%;background:#000;overflow:hidden}
    #stage,#player,#background-player{position:absolute;border:0;max-width:none}
    #background-player{filter:blur(24px);opacity:.8;pointer-events:none}
  </style></head><body><div id="stage">${layout === 'blur' ? '<div id="background-player"></div>' : ''}<div id="player"></div></div><script>
    var config=${config}, player, backgroundPlayer, mainReady=false, backgroundReady=false, allowed=Boolean(config.initialActive);
    function send(data){window.ReactNativeWebView.postMessage(JSON.stringify(data));}
    function segment(){return {videoId:config.videoId,startSeconds:config.start,...(config.end?{endSeconds:config.end}:{})};}
    function resize(){
      var availableWidth=window.innerWidth,availableHeight=window.innerHeight;
      var w=Math.min(availableWidth,availableHeight*9/16),h=w*16/9;
      Object.assign(document.getElementById('stage').style,{width:w+'px',height:h+'px',left:(availableWidth-w)/2+'px',top:(availableHeight-h)/2+'px'});
      function frame(id,cover){
        var node=document.getElementById(id);if(!node)return;
        var topCrop=cover?64:0;
        var scale=(cover?Math.max:Math.min)(w/16,(h+topCrop)/9),width=16*scale,height=9*scale;
        Object.assign(node.style,{width:width+'px',height:height+'px',left:(w-width)/2+'px',top:(cover?h-height:(h-height)/2)+'px'});
      }
      // Keep cover frames bottom-aligned with the player header above the stage.
      frame('player',config.layout==='fill');
      frame('background-player',true);
    }
    window.addEventListener('resize',resize);resize();
    function pauseBackground(){if(backgroundReady)backgroundPlayer.pauseVideo();}
    function syncBackground(){
      if(!backgroundReady||!mainReady)return;
      if(allowed&&player.getPlayerState()===1){
        var time=player.getCurrentTime();
        if(Math.abs(backgroundPlayer.getCurrentTime()-time)>.35)backgroundPlayer.seekTo(time,true);
        backgroundPlayer.playVideo();
      }else pauseBackground();
    }
    window.setPlayback=function(value){
      allowed=value;
      if(mainReady){if(allowed)player.playVideo();else player.pauseVideo();}
      if(!allowed)pauseBackground();
    };
    function onYouTubeIframeAPIReady(){
      function options(autoplay){return {videoId:config.videoId,width:'100%',height:'100%',playerVars:{controls:0,playsinline:1,autoplay:autoplay?1:0,rel:0,fs:0,disablekb:1,cc_load_policy:0,origin:config.origin,start:Math.floor(config.start)}};}
      var main=options(config.initialActive);main.events={
        onReady:function(e){
          player=e.target;mainReady=true;resize();
          if(allowed)player.loadVideoById(segment());
          else player.cueVideoById(segment());
          send({type:'ready'});
          if(allowed&&player.getPlayerState()!==1)player.playVideo();
        },
        onStateChange:function(e){
          if(e.data===1&&!allowed){player.pauseVideo();return;}
          if(e.data===0&&allowed){player.loadVideoById(segment());return;}
          syncBackground();send({type:'state',playing:e.data===1});
        },
        onAutoplayBlocked:function(){if(allowed&&mainReady){player.mute();player.playVideo();}},
        onError:function(e){pauseBackground();send({type:'error',code:e.data});}
      };player=new YT.Player('player',main);
      if(config.layout==='blur'){
        var bg=options(false);bg.events={onReady:function(e){backgroundPlayer=e.target;backgroundReady=true;backgroundPlayer.mute();backgroundPlayer.cueVideoById(segment());resize();syncBackground();}};
        backgroundPlayer=new YT.Player('background-player',bg);
      }
    }
    setInterval(function(){
      if(!mainReady||!allowed||player.getPlayerState()!==1)return;
      var time=player.getCurrentTime();
      if(config.end&&time>=config.end){player.loadVideoById(segment());time=config.start;}
      send({type:'time',seconds:time});
      syncBackground();
    },100);
  </script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;
}
