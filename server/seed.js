/* ==========================================================
   TARZ — starter data
   Used ONCE to fill an empty database on first start.
   After that, manage products, coupons and settings in the admin panel (/admin).
   Prices are in Bangladeshi Taka (৳).
   ========================================================== */
const products = [
  {
    id: 1,
    name: "Ruby Red Pearl Flower Bangle Set",
    price: 1450,
    img: "images/tarz-ruby-red.jpg",
    collection: "Bridal",
    color: "Red",
    tag: "New",
    stock: 12,
    rating: 4.9, reviews: 38,
    desc: "Four deep ruby silk bangles finished with a row of tiny pearls and two hand-set kundan flowers. Bold enough for a wedding, light enough to wear all evening.",
    details: ["Set of 4 bangles", "Pure silk thread on a lightweight base", "Kundan flower motifs and pearl rows", "Handmade — tiny variations make every set unique"]
  },
  {
    id: 2,
    name: "Maroon Kundan Silk Kangan",
    price: 950,
    img: "images/tarz-maroon-kangan.jpg",
    collection: "Heritage",
    color: "Maroon",
    stock: 4,
    rating: 4.8, reviews: 21,
    desc: "A classic kangan: rich maroon silk framed by ivory borders and a single kundan floral motif. The piece our grandmothers would recognise.",
    details: ["Set of 3 (1 kangan + 2 borders)", "Pure silk thread", "Gold-tone kundan and stud detailing", "Handmade to order"]
  },
  {
    id: 3,
    name: "Heritage Zigzag Bangle Stack",
    price: 1850,
    img: "images/tarz-heritage-stack.jpg",
    collection: "Heritage",
    color: "Brown",
    tag: "Bestseller",
    stock: 9,
    rating: 5.0, reviews: 64,
    desc: "Five stacked bangles in chocolate and cream silk with gold zigzag weaving, mirror squares and lattice stone work — our most loved design.",
    details: ["Set of 5 bangles", "Silk thread with metallic zari weaving", "Mirror and stone lattice detailing", "Handmade — allow 3–5 days to make"]
  },
  {
    id: 4,
    name: "Sage Green Kundan Bangle Set",
    price: 1350,
    img: "images/tarz-sage-green.jpg",
    collection: "Everyday",
    color: "Green",
    tag: "New",
    stock: 15,
    rating: 4.7, reviews: 17,
    desc: "Soft sage silk paired with blush-pink rings and a gold kundan centrepiece. A calm, modern colourway for daily wear and office days.",
    details: ["Set of 5 bangles", "Pure silk thread", "Gold-tone kundan centrepiece", "Lightweight, comfortable for daily wear"]
  },
  {
    id: 5,
    name: "Powder Blue Mirror Work Bangle",
    price: 1100,
    old: 1400,
    img: "images/tarz-powder-blue.jpg",
    collection: "Ocean",
    color: "Blue",
    tag: "Sale",
    stock: 6,
    rating: 4.8, reviews: 26,
    desc: "Powder blue silk with silver borders and a column of geometric mirror work. Cool, bright and perfect with white or pastel outfits.",
    details: ["Set of 3 bangles", "Silk thread with silver-tone borders", "Geometric mirror work", "Handmade to order"]
  },
  {
    id: 6,
    name: "Peach Gold Kundan Bangle Trio",
    price: 1650,
    img: "images/tarz-peach-kundan.jpg",
    collection: "Festive",
    color: "Peach",
    stock: 8,
    rating: 4.9, reviews: 33,
    desc: "Three wide peach-gold silk bangles studded with hand-placed kundan stones in leaf and drop shapes. Our festive favourite for Eid and weddings.",
    details: ["Set of 3 wide bangles", "Metallic silk thread", "Hand-placed kundan stones", "Handmade — allow 3–5 days to make"]
  },
  {
    id: 7,
    name: "Teal Pearl Royal Bangle Set",
    price: 1950,
    img: "images/tarz-teal-pearl.jpg",
    collection: "Ocean",
    color: "Teal",
    stock: 3,
    rating: 5.0, reviews: 19,
    desc: "Teal and sky-blue silk layered with pearl strings, silver zari bands and a cross of blue kundan stones — a royal statement set.",
    details: ["Set of 5 bangles", "Silk thread with silver zari bands", "Pearl rows and blue kundan stones", "Handmade to order"]
  },
  {
    id: 8,
    name: "Cream & Red Bridal Mirror Set",
    price: 2250,
    img: "images/tarz-bridal-mirror.jpg",
    collection: "Bridal",
    color: "Cream",
    tag: "Bridal",
    stock: 5,
    rating: 4.9, reviews: 42,
    desc: "Ivory silk bangles around a red centrepiece with a large mirror and leaf kundan work. Made for brides, holud and every wedding moment.",
    details: ["Set of 3 bangles", "Pure silk thread", "Mirror centrepiece with kundan leaves", "Gift box included"]
  },
  {
    id: 9,
    name: "Chocolate Stone Lattice Stack",
    price: 1750,
    img: "images/tarz-zigzag-stack.jpg",
    collection: "Festive",
    color: "Brown",
    stock: 10,
    rating: 4.8, reviews: 29,
    desc: "Rich chocolate silk with stone lattice borders, alternating with cream zigzag bangles and a band of mirror squares.",
    details: ["Set of 5 bangles", "Silk thread with zari weaving", "Stone lattice and mirror squares", "Handmade to order"]
  }
];

const sizes = ["2.2", "2.4", "2.6", "2.8", "2.10"];
const collections = ["Heritage", "Bridal", "Festive", "Ocean", "Everyday"];
const colors = { Red:"#A3192A", Maroon:"#6E1F2B", Brown:"#5C3A2A", Green:"#9BAF8E", Blue:"#9FB6D6", Teal:"#1E6F80", Peach:"#D9A27A", Cream:"#EDE3CF" };

/* Store settings (editable later in admin → Settings) */
const settings = {
  freeShippingOver: 2000,
  shipping: { inside: 80, outside: 150 },       // Inside Dhaka / Outside Dhaka
  coupons: { TARZ10: 0.10, WELCOME10: 0.10 },   // code: discount
  bkashNumber: "01XXXXXXXXX",                    // TODO: put your bKash merchant number
  nagadNumber: "01XXXXXXXXX",                    // TODO: put your Nagad number
  // WhatsApp number that receives orders — country code + number, digits only.
  // Example: for 01712-345678 write "8801712345678"
  whatsappNumber: ""                             // TODO: put your WhatsApp number
};

module.exports = { products, sizes, collections, colors, settings };
