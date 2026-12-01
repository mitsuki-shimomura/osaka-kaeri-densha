/* 「大阪からの帰り電車」Webアプリ版の、通信なしで開くための仕組み（サービスワーカー）。
   最初に開いたときにページ一式を端末へしまい、次からは通信せずに、しまった分をそのまま返す。
   build.js が下の VERSION を中身に合わせて書き換える。中身が変わると名前が変わり、新しい分にしまい直す。
   さわるのは、このアプリのフォルダの中のファイルと、名前が PREFIX で始まるしまい場所だけ。
   新しい版は、しまい終わってから有効になり、開いているページ（web-boot.js）が1回だけ開き直して入れ替える */
/* しまい場所の名前に、このアプリの置き場所（スコープ）を入れる。同じサイトの別の場所に置いた分とは混ざらない */
var PREFIX="osaka-kaeri-densha|"+encodeURIComponent(self.registration.scope)+"|";
var VERSION="5c47b7064a22";
var CACHE=PREFIX+VERSION;
var FILES=["./","./index.html","./manifest.webmanifest","./icon-512.png"];
/* FILES のうち、ページそのもの。中に STAMP（ページに埋めた版の書き方）が入っているはず */
var PAGES=["./","./index.html"];
var STAMP='PAGE_VERSION="'+VERSION+'"';

self.addEventListener("install",function(e){
  /* ブラウザが持っている古い控えを使わず、必ずサーバーから取り直す。
     ページ（PAGES）は、中に書いてある版がこの仕組みの版と同じことを確かめる。違えば、しまわずに失敗させる
     （サーバー側の入れ替えの途中で、新しい仕組みと古いページの組み合わせになるのを防ぐ。次の確認のときにやり直される）。
     全部そろってから、まとめてしまう */
  e.waitUntil(Promise.all(FILES.map(function(u){
    return fetch(new Request(u,{cache:"reload"})).then(function(res){
      if(!res.ok)throw new Error("取れませんでした: "+u);
      if(PAGES.indexOf(u)<0)return {u:u,res:res};
      return res.clone().text().then(function(text){
        if(text.indexOf(STAMP)<0)throw new Error("ページの版が合いません: "+u);
        return {u:u,res:res};
      });
    });
  })).then(function(list){
    return caches.open(CACHE).then(function(c){
      /* 1つずつの成否を最後まで待つ（途中で失敗しても、ほかの結果が出るまで先へ進まない） */
      return Promise.all(list.map(function(x){
        return c.put(x.u,x.res).then(function(){return true;},function(){return false;});
      }));
    }).then(function(oks){
      if(oks.every(function(ok){return ok;}))return;
      /* 一部しかしまえなかったら、今回の版のしまい場所だけを消して失敗にする（使っている前の版には手を出さない） */
      return caches.delete(CACHE).then(function(){throw new Error("しまえませんでした");});
    });
  }).then(function(){return self.skipWaiting();}));
});

self.addEventListener("activate",function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){return k.indexOf(PREFIX)===0&&k!==CACHE;}).map(function(k){return caches.delete(k);}));
  }).then(function(){return self.clients.claim();}));
});

/* ページからの「準備できている？」に、自分のしまい場所にページがあるかどうかで答える */
self.addEventListener("message",function(e){
  if(!e.data||e.data.type!=="check-ready"||!e.ports||!e.ports[0])return;
  var port=e.ports[0];
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(FILES.map(function(u){return c.match(u,{ignoreSearch:true});}));
  }).then(function(hits){
    port.postMessage({ready:hits.every(function(h){return !!h;}),version:VERSION});
  },function(){
    port.postMessage({ready:false,version:VERSION});
  }));
});

self.addEventListener("fetch",function(e){
  if(e.request.method!=="GET")return;
  var url=new URL(e.request.url);
  var scope=new URL(self.registration.scope);
  /* このアプリのフォルダの外への読みこみには手を出さない */
  if(url.origin!==scope.origin||url.pathname.indexOf(scope.pathname)!==0)return;
  e.respondWith(caches.open(CACHE).then(function(c){
    return c.match(e.request,{ignoreSearch:true}).then(function(hit){return hit||fetch(e.request);});
  }));
});
