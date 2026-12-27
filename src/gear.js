// Distinct profiles share the same projectile and collision integrator. Speeds in m/s.
export const GUNS = [
  {name:'ラムネポップ',detail:'連射に強い万能型',speed:25.4,delay:.119,cost:2.65,
    fan:[0],spread:.051,damage:27,range:12,life:.48,splash:.96,trail:.52,gravity:10.5,loft:1.05},
  {name:'メロンシャワー',detail:'一発で5方向へ',speed:18.5,delay:.39,cost:7.9,
    fan:[-.31,-.154,0,.154,.31],spread:.038,damage:21,range:7.4,life:.40,splash:.79,trail:.41,gravity:13.8,loft:1.31},
  {name:'レモンジェット',detail:'遠くまで届く一撃',speed:38.5,delay:.31,cost:5.8,
    fan:[0],spread:.012,damage:52,range:18,life:.49,splash:1.13,trail:.405,gravity:8.2,loft:1.28}
];

export const aimScale=gun=>gun===2?.62:1;
export const DIFFICULTIES=['のんびり','ふつう','本気'];
