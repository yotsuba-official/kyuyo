/* おまかせ給与 — つなぐ先の設定
   ここを書きかえるのは、Firebase につなぐ時だけ。
   firebase が null のあいだは「試用モード」：データは、このパソコンのブラウザの中だけに保存される。
   firebase は入っているが apiKey が空のあいだは「準備中」の画面だけが出る（まちがえて試用モードで本物のデータを入れないため）。 */
window.KQ_CONFIG = {
  appName: "おまかせ給与",

  /* 給与アプリ用の Firebase（プロジェクト yotsuba-kyuyo。2026年12月24日に作成）。
     Firebase の画面（プロジェクトの設定 → マイアプリ → おまかせ給与）の firebaseConfig と同じ内容。
     ※ 事務所のパスワードや、サービスアカウントの鍵は、ここに書かない */
  firebase: {
    apiKey: "AIzaSyD1uycazbTYOEI6zQEDcG0vKHZMZeBW6u0",
    authDomain: "yotsuba-kyuyo.firebaseapp.com",
    databaseURL: "https://yotsuba-kyuyo-default-rtdb.firebaseio.com",
    projectId: "yotsuba-kyuyo",
    messagingSenderId: "548641742102",
    appId: "1:548641742102:web:4ec4c9ce09e0347d9d4437"
  },

  /* 日報アプリ（おまかせ班長）のデータベースの住所。給与アプリは日報を「読むだけ」。日報には書きこまない */
  nippoDbUrl: "https://yotsuba-nippo-default-rtdb.firebaseio.com"
};
