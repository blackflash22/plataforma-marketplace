// Pixels de conversão: carrega os scripts oficiais só quando o produtor configura IDs.
// Nada é enviado sem configuração; os disparos marcam eventos de demonstração.
window.Pixels=(()=>{
 const carregados={};
 function script(src){if(carregados[src])return;carregados[src]=1;const s=document.createElement('script');s.async=true;s.src=src;document.head.appendChild(s)}
 function init(p){
  const id=p.pixel_id;
  switch(p.provider){
   case 'facebook':
    if(!window.fbq){const n=window.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};n.queue=[];n.version='2.0';script('https://connect.facebook.net/en_US/fbevents.js')}
    window.fbq('init',id);window.fbq('track','PageView');break;
   case 'google_ads':case 'google_analytics':{
    const tag=p.provider==='google_ads'?'AW-'+id:id;
    script('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(tag));
    window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments)};
    gtag('js',new Date());gtag('config',tag);break}
   case 'tiktok':
    if(!window.ttq){const t=window.ttq=[];t.methods=['track','page','init'];script('https://analytics.tiktok.com/i18n/pixel/events.js?sdkid='+encodeURIComponent(id)+'&lib=ttq')}
    if(window.ttq&&window.ttq.init)window.ttq.init(id);break;
   case 'pinterest':
    if(!window.pintrk){const n=window.pintrk=function(){n.queue.push(arguments)};n.queue=[];n.version='3.0';script('https://s.pinimg.com/ct/core.js')}
    window.pintrk('load',id);window.pintrk('page');break;
   case 'taboola':
    window._tfa=window._tfa||[];window._tfa.push({notify:'event',name:'page_view',id:id});script('//cdn.taboola.com/libtrc/unip/'+encodeURIComponent(id)+'/tfa.js');break;
   case 'outbrain':
    if(!window.obApi){window.obApi=function(){(window.obApi.q=window.obApi.q||[]).push(arguments)};script('https://amplify.outbrain.com/cp/obtp.js')}
    window.obApi('init',id);window.obApi('track','PAGE_VIEW');break;
   case 'kwai':
    if(!window.kwaiq){window.kwaiq=function(){(window.kwaiq.q=window.kwaiq.q||[]).push(arguments)};script('https://s21.defalendar.com/kos/i18n/pixel.js')}
    window.kwaiq('init',id);window.kwaiq('track','pageView');break;
  }
 }
 function evento(p,nome,dados){
  try{
   if(p.provider==='facebook'&&window.fbq)fbq('track',nome,dados||{});
   else if((p.provider==='google_ads'||p.provider==='google_analytics')&&window.gtag)gtag('event',nome==='Purchase'?'purchase':nome,dados||{});
   else if(p.provider==='tiktok'&&window.ttq&&ttq.track)ttq.track(nome==='Purchase'?'CompletePayment':nome,dados||{});
   else if(p.provider==='pinterest'&&window.pintrk)pintrk('track',nome==='Purchase'?'checkout':'pagevisit',dados||{});
   else if(p.provider==='taboola'&&window._tfa)_tfa.push({notify:'event',name:nome.toLowerCase(),id:p.pixel_id});
   else if(p.provider==='outbrain'&&window.obApi)obApi('track',nome);
   else if(p.provider==='kwai'&&window.kwaiq)kwaiq('track',nome==='Purchase'?'purchase':nome,dados||{});
  }catch(e){}
 }
 return {init,evento};
})();
