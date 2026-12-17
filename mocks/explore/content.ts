import type {
  ExploreContent,
  RestaurantItem,
} from "@/features/explore/services/explore-service";

const photo = (id: string, width = 900) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`;

export const restaurantsCatalog: RestaurantItem[] = [
  {
    id: "dapur-pagi",
    slug: "dapur-pagi",
    name: "Dapur Pagi",
    category: "Nasi & Lauk",
    rating: "4,8",
    distance: "1,2 km",
    preparationTime: "20–30 mnt",
    summary: "Olahan ayam panggang, sambal segar, dan paket nasi rumahan.",
    imageUrl: photo("photo-1546069901-ba9599a7e63c"),
    menus: [
      {
        id: "ayam-panggang-matah",
        name: "Ayam Panggang Sambal Matah",
        description: "Nasi hangat dengan ayam panggang berbumbu dan sambal matah.",
        imageUrl: photo("photo-1546069901-ba9599a7e63c"),
        prices: {
          grabfood: {
            price: "Rp29.500",
            isCheapest: true,
            note: "Hemat Rp2.500",
            subNote: "Ongkir Rp4.000",
          },
          gofood: {
            price: "Rp32.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp6.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp29.500)",
        },
      },
      {
        id: "nasi-ayam-bakar-madu",
        name: "Nasi Ayam Bakar Madu",
        description: "Ayam bakar olesan madu, lalapan segar, dan sambal terasi.",
        imageUrl: photo("photo-1598515214211-89d3c73ae83b"),
        prices: {
          gofood: {
            price: "Rp28.000",
            isCheapest: true,
            note: "Hemat Rp3.000",
            subNote: "Diskon 10%",
          },
          grabfood: {
            price: "Rp31.000",
            available: false,
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GoFood (Rp28.000)",
        },
      },
      {
        id: "tumis-buncis-telur",
        name: "Paket Nasi Tumis Buncis",
        description: "Menu rumahan praktis dengan buncis renyah dan telur dadar.",
        imageUrl: photo("photo-1512058564366-18510be2db19"),
        prices: {
          grabfood: {
            price: "Rp22.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Ongkir Rp3.000",
          },
          gofood: {
            price: "Rp24.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp22.000)",
        },
      },
    ],
  },
  {
    id: "warung-soto-bening",
    slug: "warung-soto-bening",
    name: "Warung Pagi",
    category: "Sup & Soto",
    rating: "4,7",
    distance: "800 m",
    preparationTime: "15–25 mnt",
    summary: "Soto ayam bening, nasi campur, dan lauk pendamping hangat.",
    imageUrl: photo("photo-1547592180-85f173990554"),
    menus: [
      {
        id: "soto-ayam-bening",
        name: "Soto Ayam Bening",
        description: "Kuah kaldu bening, suwiran ayam kampung, dan koya gurih.",
        imageUrl: photo("photo-1547592180-85f173990554"),
        prices: {
          gofood: {
            price: "Rp24.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Diskon Flash 10%",
          },
          grabfood: {
            price: "Rp26.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp3.000",
          },
          actionLabel: "Pratinjau GoFood (Rp24.000)",
        },
      },
      {
        id: "soto-daging-kuah",
        name: "Soto Daging Sapi",
        description: "Potongan daging empuk dengan kuah rempah dan perkedel.",
        imageUrl: photo("photo-1565299507177-b0ac66763828"),
        prices: {
          grabfood: {
            price: "Rp33.000",
            isCheapest: true,
            note: "Hemat Rp2.500",
            subNote: "Ongkir Rp3.000",
          },
          gofood: {
            price: "Rp35.500",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp33.000)",
        },
      },
      {
        id: "tahu-tempe-bacem",
        name: "Paket Tahu Tempe Bacem",
        description: "Isi 4 potong tahu dan tempe bacem manis gurih.",
        imageUrl: photo("photo-1604908176997-125f25cc6f3d"),
        prices: {
          gofood: {
            price: "Rp14.000",
            isCheapest: true,
            note: "Hemat Rp1.500",
            subNote: "Ongkir Rp3.000",
          },
          grabfood: {
            price: "Rp15.500",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GoFood (Rp14.000)",
        },
      },
    ],
  },
  {
    id: "oven-kecil",
    slug: "oven-kecil",
    name: "Oven Kecil",
    category: "Pizza & Pasta",
    rating: "4,9",
    distance: "1,5 km",
    preparationTime: "25–35 mnt",
    summary: "Pizza panggang tipis, pasta rumahan, dan roti bawang.",
    imageUrl: photo("photo-1513104890138-7c749659a591"),
    menus: [
      {
        id: "garden-pesto-pizza",
        name: "Garden Pesto Pizza",
        description: "Pizza tipis panggang dengan saus pesto segar dan keju.",
        imageUrl: photo("photo-1513104890138-7c749659a591"),
        prices: {
          grabfood: {
            price: "Rp54.000",
            isCheapest: true,
            note: "Hemat Rp4.000",
            subNote: "Ongkir Rp5.000",
          },
          gofood: {
            price: "Rp58.000",
            strikethrough: true,
            note: "Diskon resto habis",
            subNote: "Ongkir Rp6.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp54.000)",
        },
      },
      {
        id: "margherita-classic",
        name: "Margherita Klasik",
        description: "Saus tomat Italia, mozzarella, dan daun basil segar.",
        imageUrl: photo("photo-1574071318508-1cdbab80d002"),
        prices: {
          gofood: {
            price: "Rp49.000",
            isCheapest: true,
            note: "Hemat Rp3.000",
            subNote: "Ongkir Rp5.000",
          },
          grabfood: {
            price: "Rp52.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GoFood (Rp49.000)",
        },
      },
      {
        id: "garlic-bread-cheese",
        name: "Roti Bawang Keju",
        description: "4 potong baguette panggang dengan mentega bawang dan keju.",
        imageUrl: photo("photo-1509440159596-0249088772ff"),
        prices: {
          grabfood: {
            price: "Rp24.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Ongkir Rp4.000",
          },
          gofood: {
            price: "Rp26.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp24.000)",
        },
      },
    ],
  },
  {
    id: "bun-and-co",
    slug: "bun-and-co",
    name: "Bun & Co.",
    category: "Western",
    rating: "4,6",
    distance: "1,1 km",
    preparationTime: "20–30 mnt",
    summary: "Smash burger sapi panggang, kentang goreng, dan saus spesial.",
    imageUrl: photo("photo-1568901346375-23c9450c58cd"),
    menus: [
      {
        id: "smash-burger-klasik",
        name: "Smash Burger Klasik",
        description: "Patty daging sapi panggang, keju cheddar, dan acar renyah.",
        imageUrl: photo("photo-1568901346375-23c9450c58cd"),
        prices: {
          gofood: {
            price: "Rp39.000",
            isCheapest: true,
            note: "Hemat Rp2.500",
            subNote: "Ongkir Rp4.000",
          },
          grabfood: {
            price: "Rp41.500",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GoFood (Rp39.000)",
        },
      },
      {
        id: "double-cheese-melt",
        name: "Double Cheese Burger",
        description: "Dua lapis patty sapi, keju leleh, dan saus mustard madu.",
        imageUrl: photo("photo-1550547660-d9450f859349"),
        prices: {
          grabfood: {
            price: "Rp48.000",
            isCheapest: true,
            note: "Hemat Rp4.000",
            subNote: "Ongkir Rp4.000",
          },
          gofood: {
            price: "Rp52.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp48.000)",
        },
      },
      {
        id: "crispy-fries",
        name: "Kentang Goreng Bumbu",
        description: "Kentang goreng renyah dengan taburan paprika dan keju.",
        imageUrl: photo("photo-1573080496219-bb080dd4f877"),
        prices: {
          gofood: {
            price: "Rp19.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Ongkir Rp4.000",
          },
          grabfood: {
            price: "Rp21.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GoFood (Rp19.000)",
        },
      },
    ],
  },
  {
    id: "osteria-sore",
    slug: "osteria-sore",
    name: "Osteria Sore",
    category: "Mi & Pasta",
    rating: "4,8",
    distance: "1,9 km",
    preparationTime: "20–30 mnt",
    summary: "Pasta segar buatan rumah dengan pilihan saus krim dan tomat.",
    imageUrl: photo("photo-1473093295043-cdd812d0e601"),
    menus: [
      {
        id: "pasta-tomat-panggang",
        name: "Pasta Tomat Panggang",
        description: "Pasta al dente dengan saus tomat panggang dan basil.",
        imageUrl: photo("photo-1473093295043-cdd812d0e601"),
        prices: {
          grabfood: {
            price: "Rp44.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Ongkir Rp4.000",
          },
          gofood: {
            price: "Rp46.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp6.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp44.000)",
        },
      },
      {
        id: "carbonara-smoked-beef",
        name: "Fettuccine Carbonara",
        description: "Saus krim keju parmesan dengan potongan daging asap.",
        imageUrl: photo("photo-1612874742237-6526221588e3"),
        prices: {
          gofood: {
            price: "Rp48.000",
            isCheapest: true,
            note: "Hemat Rp3.500",
            subNote: "Diskon 10%",
          },
          grabfood: {
            price: "Rp51.500",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GoFood (Rp48.000)",
        },
      },
    ],
  },
  {
    id: "daun-dan-garpu",
    slug: "daun-dan-garpu",
    name: "Daun & Garpu",
    category: "Healthy Bowl",
    rating: "4,7",
    distance: "950 m",
    preparationTime: "15–25 mnt",
    summary: "Salad bowl segar, grain bowl, dan dressing buatan sendiri.",
    imageUrl: photo("photo-1512621776951-a57141f2eefd"),
    menus: [
      {
        id: "bowl-sayur-warna-warni",
        name: "Bowl Sayur Warna-warni",
        description: "Sayuran segar, biji-bijian panggang, dan dressing lemon.",
        imageUrl: photo("photo-1512621776951-a57141f2eefd"),
        prices: {
          gofood: {
            price: "Rp35.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Diskon 10%",
          },
          grabfood: {
            price: "Rp37.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GoFood (Rp35.000)",
        },
      },
      {
        id: "grilled-chicken-caesar",
        name: "Chicken Caesar Salad",
        description: "Selada romaine renyah, ayam panggang, dan crouton.",
        imageUrl: photo("photo-1540420773420-3366772f4999"),
        prices: {
          grabfood: {
            price: "Rp38.000",
            isCheapest: true,
            note: "Hemat Rp3.000",
            subNote: "Ongkir Rp3.000",
          },
          gofood: {
            price: "Rp41.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp38.000)",
        },
      },
    ],
  },
  {
    id: "bakmi-kencana",
    slug: "bakmi-kencana",
    name: "Bakmi Kencana",
    category: "Mi & Pasta",
    rating: "4,8",
    distance: "650 m",
    preparationTime: "15–20 mnt",
    summary: "Bakmi ayam jamur, pangsit rebus, dan bakso kuah kaldu.",
    imageUrl: photo("photo-1569718212165-3a8278d5f624"),
    menus: [
      {
        id: "bakmi-ayam-jamur",
        name: "Bakmi Ayam Jamur Komplit",
        description: "Mi kenyal dengan topping ayam kecap, jamur, dan pangsit.",
        imageUrl: photo("photo-1569718212165-3a8278d5f624"),
        prices: {
          grabfood: {
            price: "Rp27.000",
            isCheapest: true,
            note: "Hemat Rp3.000",
            subNote: "Ongkir Rp3.000",
          },
          gofood: {
            price: "Rp30.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp27.000)",
        },
      },
      {
        id: "pangsit-goreng-isi-5",
        name: "Pangsit Goreng Ayam (5 pcs)",
        description: "Pangsit goreng renyah isi daging ayam cincang.",
        imageUrl: photo("photo-1534422298391-e4f8c172dddb"),
        prices: {
          gofood: {
            price: "Rp18.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Ongkir Rp3.000",
          },
          grabfood: {
            price: "Rp20.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp3.000",
          },
          actionLabel: "Pratinjau GoFood (Rp18.000)",
        },
      },
    ],
  },
  {
    id: "kopi-ruang-teduh",
    slug: "kopi-ruang-teduh",
    name: "Kopi Ruang Teduh",
    category: "Kopi & Minuman",
    rating: "4,9",
    distance: "500 m",
    preparationTime: "10–15 mnt",
    summary: "Kopi susu gula aren, matcha latte, dan pastry panggang pagi.",
    imageUrl: photo("photo-1509042239860-f550ce710b93"),
    menus: [
      {
        id: "es-kopi-susu-aren",
        name: "Es Kopi Susu Gula Aren (Large)",
        description: "Espresso house blend, susu segar, dan gula aren organik.",
        imageUrl: photo("photo-1509042239860-f550ce710b93"),
        prices: {
          gofood: {
            price: "Rp22.000",
            isCheapest: true,
            note: "Hemat Rp3.000",
            subNote: "Diskon Flash 15%",
          },
          grabfood: {
            price: "Rp25.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp3.000",
          },
          actionLabel: "Pratinjau GoFood (Rp22.000)",
        },
      },
      {
        id: "iced-matcha-latte",
        name: "Iced Matcha Latte",
        description: "Bubuk matcha Uji dengan susu oat atau susu segar.",
        imageUrl: photo("photo-1515823064-d6e0c04616a7"),
        prices: {
          grabfood: {
            price: "Rp26.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Ongkir Rp3.000",
          },
          gofood: {
            price: "Rp28.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp26.000)",
        },
      },
    ],
  },
  {
    id: "sate-senja",
    slug: "sate-senja",
    name: "Sate Senja",
    category: "Nasi & Lauk",
    rating: "4,7",
    distance: "1,7 km",
    preparationTime: "20–30 mnt",
    summary: "Sate ayam bumbu kacang, sate taichan, dan lontong hangat.",
    imageUrl: photo("photo-1555939594-58d7cb561ad1"),
    menus: [
      {
        id: "sate-ayam-10-tusuk",
        name: "Sate Ayam Bumbu Kacang (10 Tusuk)",
        description: "Sate dada ayam panggang arang dengan bumbu kacang halus.",
        imageUrl: photo("photo-1555939594-58d7cb561ad1"),
        prices: {
          grabfood: {
            price: "Rp29.000",
            isCheapest: true,
            note: "Hemat Rp3.000",
            subNote: "Ongkir Rp4.000",
          },
          gofood: {
            price: "Rp32.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp29.000)",
        },
      },
      {
        id: "sate-taichan-pedas",
        name: "Sate Taichan Sambal Jeruk",
        description: "10 tusuk sate ayam putih dengan sambal cabai rawit segar.",
        imageUrl: photo("photo-1529042410759-befb1204b468"),
        prices: {
          gofood: {
            price: "Rp27.500",
            isCheapest: true,
            note: "Hemat Rp2.500",
            subNote: "Ongkir Rp4.000",
          },
          grabfood: {
            price: "Rp30.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GoFood (Rp27.500)",
        },
      },
    ],
  },
  {
    id: "toko-roti-manis",
    slug: "toko-roti-manis",
    name: "Toko Roti Manis",
    category: "Makanan Manis",
    rating: "4,8",
    distance: "1,4 km",
    preparationTime: "15–25 mnt",
    summary: "Croissant mentega, cinnamon roll, dan kue panggang harian.",
    imageUrl: photo("photo-1555507036-ab1f4038808a"),
    menus: [
      {
        id: "butter-croissant-box",
        name: "Butter Croissant (Isi 2)",
        description: "Croissant berlapis renyah dengan mentega Prancis.",
        imageUrl: photo("photo-1555507036-ab1f4038808a"),
        prices: {
          gofood: {
            price: "Rp34.000",
            isCheapest: true,
            note: "Hemat Rp3.000",
            subNote: "Ongkir Rp4.000",
          },
          grabfood: {
            price: "Rp37.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp4.000",
          },
          actionLabel: "Pratinjau GoFood (Rp34.000)",
        },
      },
      {
        id: "cinnamon-roll-glaze",
        name: "Cinnamon Roll Cream Cheese",
        description: "Roti gulung kayu manis hangat dengan glaze keju lembut.",
        imageUrl: photo("photo-1509365465985-25d11c17e812"),
        prices: {
          grabfood: {
            price: "Rp25.000",
            isCheapest: true,
            note: "Hemat Rp2.000",
            subNote: "Ongkir Rp4.000",
          },
          gofood: {
            price: "Rp27.000",
            strikethrough: true,
            note: "Harga normal",
            subNote: "Ongkir Rp5.000",
          },
          actionLabel: "Pratinjau GrabFood (Rp25.000)",
        },
      },
    ],
  },
];

// Demo catalog metadata used by menu grouping and the product availability state.
for (const restaurant of restaurantsCatalog) {
  for (const menu of restaurant.menus) {
    const searchable = `${menu.name} ${menu.description}`.toLocaleLowerCase("id-ID");
    menu.category = /kopi|latte|teh|minuman|matcha/.test(searchable)
      ? "Minuman"
      : /croissant|roti|roll|cake|pastry|kue/.test(searchable)
        ? "Roti & Pastry"
        : /pasta|fettuccine|carbonara/.test(searchable)
          ? "Pasta"
          : "Menu utama";
    if (menu.id === "iced-matcha-latte") menu.available = false;
  }
}

export const exploreContent: ExploreContent = {
  categories: [
    { id: "all", label: "Semua Restoran", icon: "rice" },
    { id: "rice", label: "Nasi & Lauk", icon: "rice" },
    { id: "noodles", label: "Mi & Pasta", icon: "noodles" },
    { id: "western", label: "Western", icon: "western" },
    { id: "sweet", label: "Makanan Manis", icon: "sweet" },
    { id: "coffee", label: "Kopi & Minuman", icon: "coffee" },
  ],
  restaurants: restaurantsCatalog,
};
