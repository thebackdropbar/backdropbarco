// ── The Backdrop Bar — Product Catalogue
// rentTaxed: false = bought ready-made, sales tax paid at purchase, rented unmodified,
// so the rental is not taxed again. Walls (and any item without this) are taxed.
const PRODUCTS = {

  // ── FLOWER WALLS ──────────────────────────────────────────
  'red-rose-wall': {
    id: 'red-rose-wall', buyPrice: 1500, title: 'Red Rose Flower Wall (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/red-rose-wall.jpg', 'photos/red-rose-wall-2.jpg', 'photos/red-rose-wall-3.jpg'], section: 'backdrops'
  },
  'blush-pink-wall': {
    id: 'blush-pink-wall', buyPrice: 1500, title: 'Blush Pink Flower Wall (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/blush-pink-wall.jpg', 'photos/blush-pink-wall-2.jpg'], section: 'backdrops'
  },
  'baby-blue-wall': {
    id: 'baby-blue-wall', buyPrice: 1500, title: 'Baby Blue Flower Wall (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/baby-blue-wall.jpg', 'photos/baby-blue-wall-2.jpg', 'photos/baby-blue-wall-3.jpg'], section: 'backdrops'
  },
  'garden-mix-wall': {
    id: 'garden-mix-wall', buyPrice: 1500, title: 'Garden Mix Flower Wall (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/garden-mix-wall.jpg', 'photos/garden-mix-wall-2.jpg', 'photos/garden-mix-wall-3.jpg'], section: 'backdrops'
  },
  'white-blossom-wall': {
    id: 'white-blossom-wall', buyPrice: 1500, title: 'White Blossom Flower Wall (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/white-blossom-wall.jpg', 'photos/white-blossom-wall-2.jpg', 'photos/white-blossom-wall-3.jpg'], section: 'backdrops'
  },

  'mix-and-match-wall': {
    id: 'mix-and-match-wall', title: 'Mix & Match Flower Wall (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/mix-and-match-wall.jpg', 'photos/mix-and-match-wall-2.jpg'], section: 'backdrops',
    // Colors customers can combine. Edit this list to change the choices shown on the product page.
    mixOptions: [
      { name: 'Red Rose',     swatch: '#b3152b' },
      { name: 'Blush Pink',   swatch: '#f2b8c6' },
      { name: 'Baby Blue',    swatch: '#8fb3ea' },
      { name: 'White Blossom',swatch: '#f4efe6' },
      { name: 'Garden Mix',   swatch: 'linear-gradient(135deg,#e8553e,#f3c07a,#f2b8c6)' }
    ],
    mixMin: 2, mixMax: 2
  },

  // ── NEON SIGNS ────────────────────────────────────────────
  'oh-baby-neon': {
    id: 'oh-baby-neon', title: '"Oh Baby!" Neon Sign', price: 50,
    category: 'Neon Signs', size: 'TBD', damageHold: 50,
    type: 'neon', rentTaxed: false, thumb: 'photos/oh-baby-neon-thumb.jpg', images: ['photos/oh-baby-neon.jpg', 'photos/oh-baby-neon-2.jpg'], section: 'neon',
    addonOnly: true // can only be added with a backdrop
  },
  'will-you-marry-me-neon': {
    id: 'will-you-marry-me-neon', title: '"Will You Marry Me?" Neon Sign', price: 50,
    category: 'Neon Signs', size: 'TBD', damageHold: 50,
    type: 'neon', rentTaxed: false, thumb: 'photos/will-you-marry-me-neon-thumb.jpg', images: ['photos/will-you-marry-me-neon.jpg', 'photos/will-you-marry-me-neon-2.jpg'], section: 'neon',
    addonOnly: true
  }

};

function getProduct(id) { return PRODUCTS[id] || null; }

// Lets the server functions read the same catalogue, so prices live in one place.
if (typeof module !== 'undefined') module.exports = PRODUCTS;
