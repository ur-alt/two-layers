// Generated from src/index.html. Keep the 19 role definitions identical.
const role=(prompt,anchor,maxW,maxH,lineAngle=0,lineLength=.25)=>({prompt,anchor,maxW,maxH,lineAngle,lineLength});
export const TEMPLATES=[
{id:'vehicle',name:'乗り物 × 乗客',base:role('乗り物を描いてください',[.61,.30],.72,.48),add:role('乗り物に乗るものを描いてください',[.50,.88],.35,.43),samples:['penguin','robot','cat']},
{id:'hat',name:'生き物 × 帽子',base:role('生き物を描いてください',[.50,.05],.60,.60),add:role('帽子を描いてください',[.50,.88],.45,.31),samples:['hat','crown','witchhat']},
{id:'giant',name:'巨大生物 × 背中の建物',base:role('巨大な生き物を描いてください',[.53,.17],.78,.48),add:role('背中に建てる建物を描いてください',[.50,.92],.43,.42),samples:['house','castle','tower']},
{id:'chair',name:'椅子 × 座るもの',base:role('椅子を描いてください',[.55,.48],.58,.66),add:role('椅子に座るものを描いてください',[.50,.78],.42,.50),samples:['cat','octopus','burger']},
{id:'robot',name:'ロボット × 手に持つ道具',base:role('右手を横に伸ばしたロボットを描いてください',[.94,.52],.54,.69,Math.PI/2,.20),add:role('ロボットに持たせる道具を描いてください',[.10,.53],.40,.41,Math.PI/2,.20),samples:['wand','umbrella','carrot']},
{id:'lamp',name:'魔法のランプ × 出てくるもの',base:role('魔法のランプを描いてください',[.92,.35],.62,.43,-Math.PI/3,.20),add:role('ランプから出てくるものを描いてください',[.12,.83],.49,.52,-Math.PI/3,.20),samples:['octopus','house','penguin']},
{id:'tunnel',name:'トンネル × 出てくるもの',base:role('トンネルの入り口を描いてください',[.68,.67],.65,.63,Math.PI/2),add:role('トンネルから出てくるものを描いてください',[.19,.59],.47,.43,Math.PI/2),samples:['car','cake','snail']},
{id:'toaster',name:'トースター × 飛び出すもの',base:role('トースターを描いてください',[.51,.09],.65,.48),add:role('トースターから飛び出すものを描いてください',[.50,.88],.45,.55),samples:['dino','toast','rocket']},
{id:'mirror',name:'鏡 × 映るもの',base:role('鏡を描いてください',[.50,.48],.70,.78),add:role('鏡に映るものを描いてください',[.50,.50],.42,.49),inside:[.64,.65],samples:['octopus','cactus','ghost']},
{id:'kite',name:'凧 × ぶら下がるもの',base:role('凧を描いてください',[.54,.96],.54,.49),add:role('凧にぶら下がるものを描いてください',[.50,.04],.39,.50),samples:['elephant','fridge','house']},
{id:'vacuum',name:'掃除機 × 吸い込まれるもの',base:role('右向きの掃除機を描いてください',[.96,.77],.55,.58,Math.PI/2,.20),add:role('掃除機に吸い込まれるものを描いてください',[.05,.56],.43,.50,Math.PI/2,.20),samples:['house','octopus','burger']},
{id:'magnet',name:'磁石 × 引き寄せられるもの',base:role('右向きの磁石を描いてください',[.97,.50],.53,.55,Math.PI/2,.26),add:role('磁石に引き寄せられるものを描いてください',[.05,.50],.44,.55,Math.PI/2,.25),samples:['robot','cake','car']},
{id:'tank',name:'水槽 × 泳いでいるもの',base:role('水槽を描いてください',[.50,.52],.82,.63),add:role('水槽で泳いでいるものを描いてください',[.50,.50],.55,.42),inside:[.76,.68],samples:['cow','penguin','rocket']},
{id:'clip',name:'クリップ × 挟まれているもの',base:role('右向きのクリップを描いてください',[.88,.52],.51,.56,Math.PI/2,.20),add:role('クリップに挟まれるものを描いてください',[.10,.48],.45,.62,Math.PI/2,.22),samples:['paper','fish','burger']},
{id:'volcano',name:'火山 × 噴き出すもの',base:role('火山を描いてください',[.50,.10],.76,.49),add:role('火山から噴き出すものを描いてください',[.50,.92],.49,.50),samples:['chair','fish','rocket']},
{id:'seesaw',name:'シーソー × 反対側に乗るもの',base:role('左側に何かが乗っているシーソーを描いてください',[.85,.51],.74,.54),add:role('シーソーの反対側に乗るものを描いてください',[.50,.88],.39,.48),samples:['elephant','cat','house']},
{id:'sharpener',name:'鉛筆削り × 削られているもの',base:role('右向きの鉛筆削りを描いてください',[.91,.51],.55,.56,Math.PI/2,.20),add:role('鉛筆削りに入れるものを描いてください',[.08,.51],.48,.42,Math.PI/2,.20),samples:['carrot','rocket','fish']},
{id:'treadmill',name:'ランニングマシン × 走っているもの',base:role('ランニングマシンを描いてください',[.51,.60],.72,.56),add:role('ランニングマシンで走っているものを描いてください',[.50,.94],.40,.53),samples:['dino','cow','robot']},
{id:'toothbrush',name:'歯ブラシ × 磨かれているもの',base:role('右向きの歯ブラシを描いてください',[.88,.75],.57,.30,0,.22),add:role('歯ブラシで磨かれるものを描いてください',[.40,.10],.53,.55,0,.23),samples:['car','house','burger']}
];
