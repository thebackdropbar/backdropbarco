// ── The Backdrop Bar — Product Catalogue
// All rentals are taxed. To stop taxing an item (only if your accountant confirms sales tax was
// paid on its full purchase price and it is rented unmodified), add  rentTaxed: false  to it.
const PRODUCTS = {

  // ── FLOWER WALLS ──────────────────────────────────────────
  'red-rose-wall': {
    id: 'red-rose-wall', buyPrice: 1500, title: 'Golden Gate Garden (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/red-rose-wall.jpg', 'photos/red-rose-wall-2.jpg', 'photos/red-rose-wall-3.jpg'], section: 'backdrops'
  },
  'blush-pink-wall': {
    id: 'blush-pink-wall', buyPrice: 1500, title: 'Pink Painted Ladies (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/blush-pink-wall.jpg', 'photos/blush-pink-wall-2.jpg'], section: 'backdrops'
  },
  'baby-blue-wall': {
    id: 'baby-blue-wall', buyPrice: 1500, title: 'Bay Blue Blossom (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/baby-blue-wall.jpg', 'photos/baby-blue-wall-2.jpg', 'photos/baby-blue-wall-3.jpg'], section: 'backdrops'
  },
  'garden-mix-wall': {
    id: 'garden-mix-wall', buyPrice: 1500, title: 'Floral Full House (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/garden-mix-wall.jpg', 'photos/garden-mix-wall-2.jpg', 'photos/garden-mix-wall-3.jpg'], section: 'backdrops'
  },
  'white-blossom-wall': {
    id: 'white-blossom-wall', buyPrice: 1500, title: 'Half Moon Bloom (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/white-blossom-wall.jpg', 'photos/white-blossom-wall-2.jpg', 'photos/white-blossom-wall-3.jpg'], section: 'backdrops'
  },

  'mix-and-match-wall': {
    id: 'mix-and-match-wall', title: 'Mix & Match Flower Wall (8×8 ft)', price: 399,
    category: 'Flower Walls', size: '8ft × 8ft', damageHold: 100,
    type: 'backdrop', images: ['photos/mix-and-match-wall.jpg', 'photos/mix-and-match-wall-2.jpg'], section: 'backdrops',
    // Colors customers can combine. Edit this list to change the choices shown on the product page.
    mixOptions: [
      { name: 'Golden Gate Garden', swatch: '#b3152b' },
      { name: 'Pink Painted Ladies', swatch: '#f2b8c6' },
      { name: 'Bay Blue Blossom', swatch: '#8fb3ea' },
      { name: 'Half Moon Bloom', swatch: '#f4efe6' },
      { name: 'Floral Full House', swatch: 'linear-gradient(135deg,#e8553e,#f3c07a,#f2b8c6)' }
    ],
    mixMin: 2, mixMax: 2
  },

  // ── NEON SIGNS ────────────────────────────────────────────
  'oh-baby-neon': {
    id: 'oh-baby-neon', title: '"Oh Baby!" Neon Sign', price: 50,
    category: 'Neon Signs', size: 'TBD', damageHold: 50,
    type: 'neon', thumb: 'photos/oh-baby-neon-thumb.jpg', images: ['photos/oh-baby-neon.jpg', 'photos/oh-baby-neon-2.jpg'], section: 'neon',
    addonOnly: true // can only be added with a backdrop
  },
  'will-you-marry-me-neon': {
    id: 'will-you-marry-me-neon', title: '"Will You Marry Me?" Neon Sign', price: 50,
    category: 'Neon Signs', size: 'TBD', damageHold: 50,
    type: 'neon', thumb: 'photos/will-you-marry-me-neon-thumb.jpg', images: ['photos/will-you-marry-me-neon.jpg', 'photos/will-you-marry-me-neon-2.jpg'], section: 'neon',
    addonOnly: true
  }

};

function getProduct(id) { return PRODUCTS[id] || null; }

// Lets the server functions read the same catalogue, so prices live in one place.
if (typeof module !== 'undefined') module.exports = PRODUCTS;
