'use strict';
/* ===== Dữ liệu RPG 3D ===== */
export const RARITY = [
  { n: 'Thường', c: '#c9ccd3', hex: 0xc9ccd3 },
  { n: 'Tốt', c: '#66df74', hex: 0x66df74 },
  { n: 'Hiếm', c: '#4ba7ff', hex: 0x4ba7ff },
  { n: 'Sử Thi', c: '#be70ff', hex: 0xbe70ff },
  { n: 'Huyền Thoại', c: '#ff9d35', hex: 0xff9d35 },
];

export const ATTRS = [
  { id: 'str', name: 'Sức mạnh', desc: '+2.2 Công mỗi điểm' },
  { id: 'agi', name: 'Nhanh nhẹn', desc: '+0.8% Bạo kích, +0.16 Tốc chạy, +1.2% Tốc đánh' },
  { id: 'int', name: 'Trí tuệ', desc: '+8 Mana tối đa, +0.5 Hồi mana/s' },
  { id: 'vit', name: 'Thể lực', desc: '+16 Máu tối đa, +0.7 Thủ' },
];

export const CLASSES = {
  warrior: {
    name: 'Kiếm Sĩ', icon: 'sword', color: '#e85b55', hex: 0xe85b55,
    desc: 'Cận chiến bền bỉ. Chém cung 3 đòn liên hoàn, dẫn đầu với sinh lực và giáp thép.',
    hp: 150, mp: 70, atk: 13, def: 4.5, speed: 9.2, mpRegen: 6, range: 'Cận chiến',
    skills: {
      q: { name: 'Xoáy Kiếm', cd: 7, mp: 22, icon: 'whirl', desc: 'Xoay chém toàn bộ kẻ địch quanh người.' },
      e: { name: 'Chấn Địa', cd: 10.5, mp: 30, icon: 'slam', desc: 'Nhảy tới điểm ngắm, đập đất gây choáng diện rộng.' },
      r: { name: 'Thiên Hỏa Trảm', cd: 18, mp: 42, icon: 'flame', desc: 'Tối thượng: Bùng phát vòng lửa & 3 sóng kiếm thiêu đốt.' },
    },
    weapons: ['Kiếm Sắt', 'Trường Kiếm', 'Đại Kiếm', 'Kiếm Thép', 'Kiếm Rồng'], wicon: 'sword',
  },
  archer: {
    name: 'Cung Thủ', icon: 'bow', color: '#58c876', hex: 0x58c876,
    desc: 'Tầm xa linh hoạt. Bắn nhanh, cơ động và bạo kích liên tục.',
    hp: 112, mp: 85, atk: 12, def: 2.2, speed: 10.4, mpRegen: 7, range: 'Tầm xa',
    skills: {
      q: { name: 'Mưa Tên', cd: 6, mp: 20, icon: 'rain', desc: 'Bắn loạt 7 mũi tên hình quạt.' },
      e: { name: 'Mũi Tên Xuyên', cd: 9, mp: 26, icon: 'pierce', desc: 'Mũi tên năng lượng xuyên mọi mục tiêu.' },
      r: { name: 'Bão Tên Bóng Đêm', cd: 17, mp: 42, icon: 'volley', desc: 'Tối thượng: Liên tục 12 mũi tên tự dẫn đường.' },
    },
    weapons: ['Cung Gỗ', 'Cung Săn', 'Trường Cung', 'Cung Thép', 'Cung Rồng'], wicon: 'bow',
  },
  mage: {
    name: 'Pháp Sư', icon: 'staff', color: '#7294ff', hex: 0x7294ff,
    desc: 'Phép thuật diện rộng. Mong manh nhưng sở hữu chiêu thức hủy diệt.',
    hp: 96, mp: 140, atk: 15, def: 1.5, speed: 9.4, mpRegen: 10, range: 'Phép thuật',
    skills: {
      q: { name: 'Băng Giá', cd: 8, mp: 26, icon: 'frost', desc: 'Vòng băng giá sát thương & làm chậm.' },
      e: { name: 'Thiên Lôi', cd: 10.5, mp: 34, icon: 'bolt', desc: '3 tia sét giáng xuống quanh điểm ngắm.' },
      r: { name: 'Thiên Thạch Tro Tàn', cd: 19, mp: 50, icon: 'meteor', desc: 'Tối thượng: Thiên thạch khổng lồ thiêu rụi mục tiêu.' },
    },
    weapons: ['Gậy Gỗ', 'Trượng Tro', 'Quyền Trượng', 'Gậy Pha Lê', 'Trượng Rồng'], wicon: 'staff',
  },
};

export const ENEMIES = {
  slime: { name: 'Slime Tro', hp: 28, dmg: 7, speed: 3.4, r: 0.72, aggro: 12.5, xp: 1.1, gold: [2, 6], lvl: [1, 3] },
  wolf: { name: 'Sói Xám', hp: 42, dmg: 10, speed: 6.4, r: 0.85, aggro: 15.5, xp: 1.55, gold: [3, 8], lvl: [3, 5] },
  bat: { name: 'Dơi Đầm Lầy', hp: 25, dmg: 8, speed: 6.8, r: 0.65, aggro: 16.5, xp: 1.4, gold: [3, 8], lvl: [4, 6] },
  skeleton: { name: 'Xương Cung Thủ', hp: 48, dmg: 12, speed: 4.1, r: 0.7, aggro: 20, xp: 1.9, gold: [6, 12], lvl: [6, 8] },
  golem: { name: 'Golem Đá', hp: 165, dmg: 26, speed: 2.7, r: 1.35, aggro: 15, xp: 4.6, gold: [20, 36], lvl: [8, 10] },
  boss: { name: 'Lãnh Chúa Tro', hp: 1020, dmg: 19, speed: 4.4, r: 1.65, aggro: 28, xp: 70, gold: [250, 360], lvl: [12, 12] },
};

export const ARMOR_NAMES = ['Áo Vải', 'Giáp Da', 'Giáp Xích', 'Giáp Thép', 'Giáp Rồng'];
export const CHARM_NAMES = ['Nhẫn', 'Bùa Hộ Mệnh', 'Mặt Dây', 'Ấn Chú'];
export const EPITHETS = ['của Tro Tàn', 'của Sói Đêm', 'của Bão Tố', 'của Bóng Tối', 'của Rồng Lửa', 'của Vì Sao', 'của Lãng Quên'];

export const QUESTS = {
  q_slime: {
    name: 'Nỗi Lo Của Làng', giver: 'aldric', requires: [],
    offer: ['Ngươi đến đúng lúc lắm, lữ khách! Lũ Slime Tro đang tràn ra từ Rừng Thì Thầm và phá hoại quanh làng.', 'Hãy tiêu diệt 6 con Slime Tro. Mũi tên vàng xoay quanh chân ngươi sẽ dẫn đường!'],
    hint: 'Tiêu diệt Slime Tro quanh Làng Embervale.',
    done: ['Tuyệt vời! Quanh làng yên ổn rồi. Đây là phần thưởng xứng đáng cho ngươi.'],
    obj: [{ type: 'kill', target: 'slime', n: 6, label: 'Diệt Slime Tro' }],
    reward: { xp: 100, gold: 55, item: { slot: 'weapon', ilvl: 2, rar: 1 } },
  },
  q_wolf: {
    name: 'Bầy Sói Đói', giver: 'aldric', requires: ['q_slime'],
    offer: ['Đàn Sói Xám đang rình rập dọc đường mòn phía Tây và phía Nam.', 'Hãy săn 6 con Sói Xám. Chúng nhanh và hay lao tới — nhớ lăn né bằng phím Space!'],
    hint: 'Săn Sói Xám sâu hơn trong Rừng Thì Thầm.',
    done: ['Bầy sói đã tan rã. Embervale nợ ngươi một ân tình lớn.'],
    obj: [{ type: 'kill', target: 'wolf', n: 6, label: 'Săn Sói Xám' }],
    reward: { xp: 280, gold: 100, item: { slot: 'armor', ilvl: 4, rar: 2 } },
  },
  q_herb: {
    name: 'Cỏ Huyết Đầm Lầy', giver: 'mira', requires: ['q_slime'],
    offer: ['Ta là Mira, thầy thuốc của làng. Nhiều người bị nhiễm bụi độc từ vùng Đầm Lầy Sương Độc phía Đông Nam.', 'Hãy hái giúp ta 4 bụi Cỏ Huyết phát sáng màu đỏ trong đầm lầy nhé!'],
    hint: 'Hái Cỏ Huyết phát sáng trong Đầm Lầy Đông Nam.',
    done: ['Đủ Cỏ Huyết rồi! Ta sẽ pha thuốc giải ngay. Nhận lấy báu vật này đi.'],
    obj: [{ type: 'collect', target: 'herb', n: 4, label: 'Hái Cỏ Huyết' }],
    reward: { xp: 320, gold: 95, mp: 2, item: { slot: 'charm', ilvl: 5, rar: 2 } },
  },
  q_boss: {
    name: 'Lãnh Chúa Tro', giver: 'aldric', requires: ['q_wolf', 'q_herb'],
    offer: ['Giờ là lúc ta nói sự thật: mọi tai họa đều phát nguồn từ Hầm Ngục Tro Tàn trên cao nguyên Đông Bắc.', 'Lãnh Chúa Tro — vị hiệp sĩ bị nguyền rủa — đã thức tỉnh cùng đạo quân xương. Hãy tiêu diệt hắn.', 'Nhớ ghé Lò Rèn Borin cường hóa vũ khí và chuẩn bị đầy đủ thuốc trước khi bước qua cổng đá!'],
    hint: 'Theo con đường đá lên Đông Bắc, bước vào Hầm Ngục Tro Tàn và hạ Lãnh Chúa Tro.',
    done: ['Ngươi... đã làm được! Embervale sẽ khắc ghi tên ngươi mãi mãi, người anh hùng!'],
    obj: [{ type: 'boss', target: 'boss', n: 1, label: 'Hạ gục Lãnh Chúa Tro' }],
    reward: { xp: 1650, gold: 600, item: { slot: 'weapon', ilvl: 12, rar: 4 } },
  },
};

export const NPCS = {
  aldric: { name: 'Trưởng Làng Aldric', role: 'quest', body: '#7c4c94', hair: '#e8e4dc', hat: 'none', beard: true, cloak: '#4d2b63', lines: ['Cầu cho ngọn lửa Embervale luôn rực sáng, lữ khách.', 'Đỉnh đồi Đông Bắc... cánh cổng đá xưa chưa từng mở lại cho tới đêm nay.'] },
  borin: { name: 'Thợ Rèn Borin', role: 'shop', body: '#8f5829', hair: '#4a2e14', hat: 'none', apron: true, lines: ['Thép tốt không bao giờ phản bội chủ nhân. Cần mua đồ hay cường hóa cứ bảo!', 'Đứng cạnh lửa trại trong làng giúp ngươi hồi máu và mana nhanh lắm đấy.'] },
  mira: { name: 'Thầy Thuốc Mira', role: 'quest', body: '#3c9b78', hair: '#92402c', hat: 'hood', cloak: '#25614b', lines: ['Ngươi bị thương à? Để ta chữa lành miễn phí cho.', 'Đầm Lầy Sương Độc có nhiều dơi, hãy cẩn thận khi hái thuốc.'] },
  rowan: { name: 'Lữ Khách Rowan', role: 'talk', body: '#465e8f', hair: '#2a2626', hat: 'cap', cloak: '#2d3f64', lines: ['Sau cánh cổng này là Đấu Trường Tro Tàn. Tiếng gầm vẫn vọng qua làn sương...', 'Hãy cường hóa trang bị và chuẩn bị sẵn bình máu trước khi tiến vào!', 'Golem Đá rất chậm nhưng cú giậm của nó tạo ra sóng chấn động cực mạnh.'] },
};

export const ZONE_NAMES = ['Rừng Thì Thầm', 'Đầm Lầy Sương Độc', 'Hầm Ngục Tro Tàn', 'Làng Embervale'];
export const SLOT_LABELS = { weapon: 'Vũ khí', armor: 'Giáp', charm: 'Bùa chú' };
