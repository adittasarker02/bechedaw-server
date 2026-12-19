import { ObjectId } from "mongodb";
import { hashPassword } from "better-auth/crypto";
import { connectDB, col, closeDB } from "../config/db.js";

const PASSWORD = process.env.SEED_PASSWORD || "Demo@1234";
const daysAgo = (n) => new Date(Date.now() - n * 86400000);
// Set SEED_IMAGE_EXT=jpg to use your own photos from client/public/products/<name>.jpg
const EXT = process.env.SEED_IMAGE_EXT || "svg";
const img = (name) => `/products/${name}.${EXT}`;

const categories = [
  ["Electronics", "Phones, laptops, cameras and audio", "electronics"],
  ["Furniture", "Sofas, beds, tables and storage", "furniture"],
  ["Vehicles", "Bikes, motorcycles and cars", "vehicles"],
  ["Books", "Textbooks, novels and study guides", "books"],
  ["Fashion", "Clothing, shoes and accessories", "fashion"],
  ["Home Appliances", "Fridges, fans and kitchen tools", "home-appliances"],
  ["Sports & Hobbies", "Instruments, gear and games", "sports-hobbies"],
  ["Kids & Baby", "Strollers, toys and baby gear", "kids-baby"],
];

const people = [
  ["Admin Bechedaw", "admin@bechedaw.com", "admin", undefined],
  ["Nusrat Jahan", "buyer@bechedaw.com", "user", undefined],
  ["Tanvir Ahmed", "seller@bechedaw.com", "seller", "approved", "Tanvir Traders"],
  ["Farhana Akter", "farhana@bechedaw.com", "seller", "approved", "Farhana Home & Living"],
  ["Rakib Hasan", "rakib@bechedaw.com", "seller", "approved", "Rakib Gadgets"],
  ["Mim Chowdhury", "pending@bechedaw.com", "seller", "pending", "Mim Closet"],
  ["Sabbir Rahman", "sabbir@bechedaw.com", "user", undefined],
  ["Ishrat Karim", "ishrat@bechedaw.com", "user", undefined],
];

// [title, category, condition, price, location, seller index, image, description]
const listings = [
  ["iPhone 13 128GB, 88% battery", 0, "used", 62000, "Gulshan, Dhaka", 4, "iphone-13", "Blue iPhone 13 with original box and charger. Battery health 88%, no scratches on the screen, always used with a case."],
  ["Samsung Galaxy A54 8/128", 0, "like-new", 34500, "Dhanmondi, Dhaka", 4, "samsung-a54", "Bought eight months ago, used by one person. Official warranty remains until next September."],
  ["Redmi Note 12 with box", 0, "used", 17500, "Mirpur, Dhaka", 4, "redmi-note", "Works perfectly. Small dent on the frame, screen is clean. Fast charger included."],
  ["Lenovo ThinkPad T480, i5 16GB", 0, "refurbished", 38000, "Uttara, Dhaka", 4, "thinkpad", "Refurbished with a new SSD and fresh battery. Good for office work, coding and online classes."],
  ["MacBook Air M1 256GB", 0, "used", 82000, "Banani, Dhaka", 4, "macbook", "Battery cycle count 212. Comes with the original charger. Minor wear on the bottom case."],
  ["Dell 24 inch IPS monitor", 0, "used", 9500, "Mohammadpur, Dhaka", 4, "dell-monitor", "Full HD IPS panel with HDMI and VGA. No dead pixels."],
  ["Canon EOS 700D with 18-55 lens", 0, "used", 36000, "Chattogram", 2, "canon-dslr", "Shutter count about 22,000. Includes two batteries, a bag and a memory card."],
  ["Sony wireless headphones", 0, "like-new", 11500, "Sylhet", 4, "sony-headphones", "Noise cancelling works well. Used for three months, case and cable included."],
  ["Smartwatch with heart-rate sensor", 0, "used", 4200, "Rajshahi", 4, "smartwatch", "Tracks steps, sleep and heart rate. Strap replaced last month."],
  ["L-shape fabric sofa set", 1, "used", 28000, "Bashundhara, Dhaka", 3, "sofa-set", "Five-seater in teal fabric. Covers are removable and washable. Buyer arranges transport."],
  ["Ergonomic office chair", 1, "like-new", 6500, "Gulshan, Dhaka", 3, "office-chair", "Adjustable height and lumbar support. Used at home for six months."],
  ["Three-door wooden wardrobe", 1, "used", 18500, "Khulna", 3, "wardrobe", "Solid mahogany with two hanging sections and a drawer. Lock and key included."],
  ["Six-seater dining table", 1, "used", 21000, "Mirpur, Dhaka", 3, "dining-table", "Teak finish with a glass-protected top. Chairs sold separately."],
  ["Study table with drawer", 1, "like-new", 5200, "Chattogram", 3, "study-table", "Sturdy table for students, with one drawer and a bookshelf on the side."],
  ["Phoenix Roadster bicycle, 26 inch", 2, "used", 7800, "Dhanmondi, Dhaka", 2, "bicycle", "Single speed, new tyres and chain. Ready to ride."],
  ["Honda CB Hornet 160R, 2019", 2, "used", 215000, "Uttara, Dhaka", 2, "honda-bike", "Single owner, registration and tax token up to date. Serviced two months ago."],
  ["Toyota Axio 2014", 2, "used", 1350000, "Gulshan, Dhaka", 2, "toyota-axio", "Pearl white, 78,000 km driven, all papers clear. Test drive possible on weekends."],
  ["HSC Physics and Chemistry set", 3, "used", 1400, "Dhanmondi, Dhaka", 3, "textbooks", "Four books with light pencil notes. Good for HSC revision."],
  ["Bangla classic novel collection", 3, "like-new", 1800, "Sylhet", 3, "novel", "Twelve novels in good condition, read once."],
  ["Genuine leather jacket, size L", 4, "like-new", 6800, "Banani, Dhaka", 3, "leather-jacket", "Worn three times. Brown, full zip, inner lining intact."],
  ["Denim jacket, size M", 4, "used", 1500, "Rajshahi", 3, "denim-jacket", "Classic washed denim. Soft and comfortable, no tears."],
  ["Nike running shoes, size 42", 4, "like-new", 3800, "Mohammadpur, Dhaka", 2, "running-shoes", "Used for a few runs. Clean soles and original box."],
  ["Walton 310L refrigerator", 5, "used", 29500, "Uttara, Dhaka", 3, "fridge", "Frost-free double door. Cooling is excellent. Compressor warranty left for one year."],
  ["Front-load washing machine 7kg", 5, "used", 24000, "Bashundhara, Dhaka", 3, "washing-machine", "Eight programs, quiet spin. Reason for sale: moving abroad."],
  ["Ceiling fan, 56 inch", 5, "like-new", 2300, "Chattogram", 3, "ceiling-fan", "Low-noise motor, used for one season. Regulator included."],
  ["Kitchen blender with two jars", 5, "used", 1900, "Khulna", 3, "blender", "500W motor, glass jar and grinder jar."],
  ["Yamaha acoustic guitar", 6, "used", 12500, "Dhanmondi, Dhaka", 2, "acoustic-guitar", "Good tone and low action. Soft case and spare strings included."],
  ["Size 5 football", 6, "new", 1100, "Sylhet", 2, "football", "Unused, bought as a gift but never opened."],
  ["Foldable baby stroller", 7, "like-new", 7200, "Gulshan, Dhaka", 3, "baby-stroller", "Folds with one hand, rain cover included. Used for six months."],
  ["Smart LED TV 43 inch", 0, "refurbished", 26500, "Mirpur, Dhaka", 4, "tv-smart", "Wi-Fi with streaming apps. Refurbished panel with six-month shop guarantee."],
];

const reviewTexts = [
  "Item matched the description exactly. Seller delivered the same day.",
  "Smooth deal and honest seller. Packaging was careful.",
  "Good condition for the price. Would buy again.",
  "Quick replies and fair pricing. Recommended.",
  "Product was as shown in the photos.",
];

async function run() {
  await connectDB();
  for (const name of ["users", "account", "session", "jwks", "categories", "listings", "orders", "payments", "reviews", "sellerApplications", "notifications"]) {
    await col(name).deleteMany({});
  }

  const hash = await hashPassword(PASSWORD);
  const users = [];
  for (const [name, email, role, sellerStatus, businessName] of people) {
    const _id = new ObjectId();
    const created = daysAgo(120);
    users.push({
      _id, name, email, emailVerified: true, role, sellerStatus, businessName,
      businessDescription: businessName ? `${businessName} sells carefully checked pre-owned goods.` : undefined,
      phone: "01700000000", address: "Dhaka, Bangladesh", profileImage: "", isBanned: false, wishlist: [],
      createdAt: created, updatedAt: created,
    });
    await col("account").insertOne({
      _id: new ObjectId(), userId: _id, accountId: String(_id), providerId: "credential", password: hash, createdAt: created, updatedAt: created,
    });
  }
  await col("users").insertMany(users.map((u) => Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined))));
  const [admin, buyer, , , , pendingSeller, buyer2, buyer3] = users;

  await col("sellerApplications").insertMany(
    users.filter((u) => u.role === "seller").map((u) => ({
      userId: u._id, businessName: u.businessName, businessDescription: u.businessDescription, nidOrDocument: "",
      status: u.sellerStatus, reviewedBy: u.sellerStatus === "approved" ? admin._id : null,
      reviewedAt: u.sellerStatus === "approved" ? daysAgo(100) : null, createdAt: daysAgo(115),
    }))
  );

  const cats = categories.map(([name, description, slug]) => ({
    _id: new ObjectId(), name, description, image: `/products/cat-${slug}.${EXT}`, isActive: true, createdAt: daysAgo(150),
  }));
  await col("categories").insertMany(cats);

  const docs = listings.map(([title, c, condition, price, location, s, image, description], i) => ({
    _id: new ObjectId(), title, description, images: [img(image)], price,
    categoryId: cats[c]._id, condition, location, sellerId: users[s]._id,
    status: "active", isFeatured: i % 4 === 0, sellerActive: true, views: 40 + ((i * 37) % 260),
    createdAt: daysAgo(100 - i * 3), updatedAt: daysAgo(100 - i * 3),
  }));
  // A few pending/rejected listings so admin moderation has work to do.
  docs[27].status = "pending";
  docs[28].status = "pending";
  docs[29].status = "rejected";
  await col("listings").insertMany(docs);

  // Historic orders spread over six months for the charts.
  const history = [
    [3, 170, "delivered", buyer], [5, 150, "delivered", buyer2], [2, 140, "delivered", buyer3],
    [14, 120, "delivered", buyer], [13, 100, "delivered", buyer2], [20, 80, "delivered", buyer3],
    [26, 60, "delivered", buyer], [8, 45, "delivered", buyer2], [23, 30, "shipped", buyer],
    [7, 14, "confirmed", buyer3], [1, 6, "confirmed", buyer2],
  ];
  let n = 0;
  for (const [li, age, status, who] of history) {
    const l = docs[li];
    const orderId = new ObjectId();
    const at = daysAgo(age);
    await col("orders").insertOne({
      _id: orderId, buyerId: who._id, sellerId: l.sellerId, listingId: l._id, listingTitle: l.title, listingImage: l.images[0],
      amount: l.price, status, paymentStatus: "paid",
      shippingAddress: { name: who.name, phone: "01711111111", address: "House 12, Road 5", city: "Dhaka" },
      confirmedAt: at, createdAt: at, updatedAt: at, ...(status === "delivered" && { deliveredAt: at }),
    });
    await col("payments").insertOne({
      orderId, transactionId: `BDSEED${String(++n).padStart(4, "0")}`, amount: l.price, method: "sslcommerz",
      status: "paid", gatewayResponse: { seeded: true }, createdAt: at,
    });
    await col("listings").updateOne({ _id: l._id }, { $set: { status: "sold", soldOrderId: orderId } });
    if (status === "delivered") {
      await col("reviews").insertOne({
        orderId, reviewerId: who._id, sellerId: l.sellerId, listingId: l._id,
        rating: 4 + (n % 2), comment: reviewTexts[n % reviewTexts.length], createdAt: at,
      });
    }
  }

  await col("notifications").insertMany([
    { userId: buyer._id, title: "Welcome to Bechedaw", message: "Browse listings and save the ones you like.", link: "/listings", isRead: false, createdAt: new Date() },
  ]);
  console.log("Seeded. Password for every demo account:", PASSWORD);
  console.log("Pending seller account:", pendingSeller.email);
}

run().then(closeDB).catch((e) => { console.error(e); process.exit(1); });
