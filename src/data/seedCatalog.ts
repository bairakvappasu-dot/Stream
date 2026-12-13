import type {
  MediaItem,
  MediaKind,
  PlaylistItem,
  ProviderManifest,
  SourceStream,
  TrackCategory,
  TrackItem,
} from '@/types';

const PALETTE = [
  '#16A34A',
  '#F59E0B',
  '#0D9488',
  '#E11D48',
  '#2563EB',
  '#D97706',
  '#059669',
  '#7C3AED',
];

const CORE_MOVIES: Array<{
  id: string;
  titleTa: string;
  titleEn: string;
  year: number;
  kind: MediaKind;
  durationSec: number;
  rating: number;
  ageRating?: 'U' | 'UA' | 'A';
  genres: string[];
  cast: string[];
  director: string;
  synopsisTa: string;
  synopsisEn: string;
  posterUrl?: string;
  backdropUrl?: string;
  featured?: boolean;
}> = [
  {
    id: 'mov-001',
    titleTa: 'காவேரி இரவு',
    titleEn: 'Kaveri Iravu',
    year: 2024,
    kind: 'movie',
    durationSec: 7920,
    rating: 8.7,
    ageRating: 'UA',
    genres: ['Thriller', 'Mystery', 'Neo-Noir'],
    cast: ['விஜய் சேதுபதி', 'நித்யா மேனன்', 'பசுபதி'],
    director: 'வெற்றிமாறன்',
    synopsisTa: 'காவேரி ஆற்றங்கரையில் மர்மமாக மறையும் இரவு ரயில் பயணியைத் தேடும் ஒரு எழுத்தாளரின் திகில் பயணம்.',
    synopsisEn: 'A nocturnal writer investigates a vanishing train passenger along the misty banks of the Kaveri river.',
    posterUrl: '/images/poster_thriller_kaveri.jpg',
    backdropUrl: '/images/hero_tamil_cinema.jpg',
    featured: true,
  },
  {
    id: 'mov-002',
    titleTa: 'மதுரை மல்லிகை',
    titleEn: 'Madurai Malligai',
    year: 2023,
    kind: 'movie',
    durationSec: 8400,
    rating: 8.5,
    ageRating: 'U',
    genres: ['Family', 'Drama', 'Music'],
    cast: ['கார்த்தி', 'ஐஸ்வர்யா ராஜேஷ்', 'ராஜ்கிரண்'],
    director: 'மாரி செல்வராஜ்',
    synopsisTa: 'மதுரை மல்லிகை சந்தையில் மூன்று தலைமுறைகளாகப் பூ வியாபாரம் செய்யும் குடும்பத்தின் பாசமும் போராட்டமும்.',
    synopsisEn: 'Three generations of jasmine growers in Madurai navigate tradition, melody, and changing times.',
    posterUrl: '/images/poster_drama_madurai.jpg',
    backdropUrl: '/images/poster_drama_madurai.jpg',
    featured: true,
  },
  {
    id: 'mov-003',
    titleTa: 'சென்னை வானிலை',
    titleEn: 'Chennai Vaanilai',
    year: 2025,
    kind: 'movie',
    durationSec: 7380,
    rating: 8.4,
    ageRating: 'UA',
    genres: ['Sci-Fi', 'Drama', 'Monsoon'],
    cast: ['சூர்யா', 'சாய் பல்லவி', 'பிரகாஷ் ராஜ்'],
    director: 'சுதா கொங்கரா',
    synopsisTa: 'வங்கக் கடல் புயலைக் கணிக்கும் சென்னை வானிலை ஆய்வாளர் எதிர்கொள்ளும் காலநிலை மர்மம்.',
    synopsisEn: 'A Chennai coastal meteorologist uncovers an atmospheric anomaly during an intense Bay of Bengal monsoon.',
    posterUrl: '/images/poster_scifi_chennai.jpg',
    backdropUrl: '/images/hero_tamil_cinema.jpg',
    featured: true,
  },
  {
    id: 'mov-004',
    titleTa: 'வண்டலூர் சதுக்கம்',
    titleEn: 'Vandalur Sadhukkam',
    year: 1994,
    kind: 'movie',
    durationSec: 8820,
    rating: 9.1,
    ageRating: 'U',
    genres: ['Comedy', 'Classic', '90s'],
    cast: ['கமல்ஹாசன்', 'ஊர்வசி', 'நாகேஷ்', 'கிரேசி மோகன்'],
    director: 'சிங்கீதம் சீனிவாச ராவ்',
    synopsisTa: 'தொண்ணூறுகளின் நகைச்சுவை விருந்தாக சென்னையின் பழைய வீட்டில் நடக்கும் குழப்பக் கல்யாண கலாட்டா.',
    synopsisEn: 'A classic 90s Chennai comedy of mistaken identities inside a bustling ancestral bungalow.',
    featured: true,
  },
  {
    id: 'mov-005',
    titleTa: 'திருச்சி எக்ஸ்பிரஸ்',
    titleEn: 'Trichy Express',
    year: 1998,
    kind: 'movie',
    durationSec: 8500,
    rating: 8.8,
    ageRating: 'U',
    genres: ['Comedy', 'Adventure', '90s'],
    cast: ['கமல்ஹாசன்', 'பிரபுதேவா', 'சிம்ரன்', 'வடிவேலு'],
    director: 'கே.எஸ். ரவிக்குமார்',
    synopsisTa: 'சென்னையிலிருந்து திருச்சி செல்லும் இரவு ரயிலில் நான்கு நண்பர்கள் சந்திக்கும் நகைச்சுவை சம்பவங்கள்.',
    synopsisEn: 'Four friends embark on a riotous overnight rail trip from Chennai to Trichy filled with comic detours.',
  },
  {
    id: 'mov-006',
    titleTa: 'நாயகன் நிழல்',
    titleEn: 'Nayagan Nizhal',
    year: 1987,
    kind: 'movie',
    durationSec: 9100,
    rating: 9.3,
    ageRating: 'A',
    genres: ['Crime', 'Drama', 'Classic'],
    cast: ['கமல்ஹாசன்', 'சரண்யா', 'ஜனகராஜ்'],
    director: 'மணிரத்னம்',
    synopsisTa: 'தூத்துக்குடியிலிருந்து மும்பை துறைமுகத்திற்குச் செல்லும் ஒரு சாமானியனின் எழுச்சியும் மனப் போராட்டமும்.',
    synopsisEn: 'An iconic chronicle of a Tamil dockworker who rises into a feared guardian of his community.',
  },
  {
    id: 'mov-007',
    titleTa: 'அலைபாயும் மனம்',
    titleEn: 'Alaipayum Manam',
    year: 2000,
    kind: 'movie',
    durationSec: 9360,
    rating: 8.6,
    ageRating: 'U',
    genres: ['Romance', 'Music', 'Drama'],
    cast: ['மாதவன்', 'ஷாலினி', 'அரவிந்த் சாமி'],
    director: 'மணிரத்னம்',
    synopsisTa: 'சென்னை மின்சார ரயிலில் மலரும் காதலும், திருமணத்திற்குப் பிந்தைய வாழ்க்கைப் புரிதலும்.',
    synopsisEn: 'A spirited young couple navigates secret marriage and everyday reality along Chennai suburban trains.',
  },
  {
    id: 'mov-008',
    titleTa: 'பருத்திவீரன் காடு',
    titleEn: 'Paruthiveeran Kaadu',
    year: 2007,
    kind: 'movie',
    durationSec: 9600,
    rating: 8.7,
    ageRating: 'A',
    genres: ['Rural', 'Drama', 'Action'],
    cast: ['கார்த்தி', 'பிரியாமணி', 'பொன்வண்ணன்'],
    director: 'அமீர்',
    synopsisTa: 'மதுரை கிராமத்து மண்வாசனையோடு காதலையும் வன்மத்தையும் பேசும் அழுத்தமான படைப்பு.',
    synopsisEn: 'An unflinching rural portrait set in the red-soil villages around Madurai.',
  },
  {
    id: 'mov-009',
    titleTa: 'தஞ்சை ஓவியம்',
    titleEn: 'Thanjai Oviyam',
    year: 2022,
    kind: 'movie',
    durationSec: 7600,
    rating: 8.2,
    ageRating: 'U',
    genres: ['History', 'Art', 'Drama'],
    cast: ['விக்ரம்', 'திரிஷா', 'நாசர்'],
    director: 'பா. ரஞ்சித்',
    synopsisTa: 'தஞ்சாவூர் தங்க ஓவியக் கலைஞர்களின் பாரம்பரியத்தையும் இசை மரபையும் மீட்டெடுக்கும் கதை.',
    synopsisEn: 'Artisans in Thanjavur fight to preserve centuries-old gold-leaf painting traditions.',
  },
  {
    id: 'mov-010',
    titleTa: 'கொடைக்கானல் பனி',
    titleEn: 'Kodaikanal Pani',
    year: 2024,
    kind: 'movie',
    durationSec: 7100,
    rating: 8.1,
    ageRating: 'UA',
    genres: ['Mystery', 'Thriller'],
    cast: ['தனுஷ்', 'நிவேதா தாமஸ்', 'கௌதம் மேனன்'],
    director: 'கார்த்திக் சுப்புராஜ்',
    synopsisTa: 'மலை உச்சிப் பனியில் சிக்கும் ஐந்து நண்பர்கள் எதிர்கொள்ளும் புதிரான ஒரு இரவு.',
    synopsisEn: 'A foggy night in Kodaikanal turns into a tense psychological puzzle for five old friends.',
  },
];

const EXTRA_TAMIL_MOVIES: Array<[string, string, number, MediaKind, string[], string, string, 'U' | 'UA' | 'A']> = [
  ['மும்பை எக்ஸ்பிரஸ்', 'Mumbai Express (90s Cut)', 1996, 'movie', ['Comedy', 'Classic', '90s'], 'கமல்ஹாசன், மனிஷா கொய்ராலா', 'சிங்கீதம் சீனிவாச ராவ்', 'U'],
  ['தளபதி கர்ணா', 'Thalapathi Karna', 1991, 'movie', ['Drama', 'Action', 'Classic'], 'ரஜினிகாந்த், மம்மூட்டி', 'மணிரத்னம்', 'UA'],
  ['பாட்ஷா மாணிக்கம்', 'Baasha Manikkam', 1995, 'movie', ['Action', 'Classic', '90s'], 'ரஜினிகாந்த், நக்மா', 'சுரேஷ் கிருஷ்ணா', 'UA'],
  ['பஞ்சதந்திரம் டிரிப்', 'Panchathanthiram Trip', 1999, 'movie', ['Comedy', '90s'], 'கமல்ஹாசன், சிம்ரன், ஜெயராம்', 'கே.எஸ். ரவிக்குமார்', 'U'],
  ['அன்பே சிவம் பயணம்', 'Anbe Sivam Payanam', 2003, 'movie', ['Drama', 'Comedy'], 'கமல்ஹாசன், மாதவன்', 'சுந்தர்.சி', 'U'],
  ['கண்ணத்தில் முத்தமிட்டால்', 'Kannathil Muthamittal', 2002, 'movie', ['Drama', 'Family'], 'மாதவன், சிம்ரன், கீர்த்தனா', 'மணிரத்னம்', 'U'],
  ['சூரரைப் போற்று வானம்', 'Soorarai Vaanam', 2020, 'movie', ['Biopic', 'Drama'], 'சூர்யா, அபர்ணா பாலமுரளி', 'சுதா கொங்கரா', 'U'],
  ['ஜெய் பீம் நீதி', 'Jai Bhim Needhi', 2021, 'movie', ['Legal', 'Drama'], 'சூர்யா, லிஜோமோல் ஜோஸ்', 'டி.ஜே. ஞானவேல்', 'UA'],
  ['அசுரன் நெல்', 'Asuran Nel', 2019, 'movie', ['Action', 'Rural'], 'தனுஷ், மஞ்சு வாரியர்', 'வெற்றிமாறன்', 'UA'],
  ['வடசென்னை துறைமுகம்', 'Vada Chennai Harbour', 2018, 'movie', ['Crime', 'Drama'], 'தனுஷ், ஐஸ்வர்யா ராஜேஷ்', 'வெற்றிமாறன்', 'A'],
  ['காக்கா முட்டை பிட்சா', 'Kaaka Muttai', 2015, 'movie', ['Drama', 'Indie'], 'விக்னேஷ், ரமேஷ், ஐஸ்வர்யா', 'மணிகண்டன்', 'U'],
  ['பரியேறும் பெருமாள்', 'Pariyerum Perumal', 2018, 'movie', ['Drama', 'Social'], 'கதிர், ஆனந்தி', 'மாரி செல்வராஜ்', 'UA'],
  ['சூப்பர் டீலக்ஸ் கதை', 'Super Deluxe Chronicles', 2019, 'movie', ['Anthology', 'Thriller'], 'விஜய் சேதுபதி, சமந்தா', 'தியாகராஜன் குமாரராஜா', 'A'],
  ['96 ராம் ஜானு', '96 Ram Jaanu', 2018, 'movie', ['Romance', 'Nostalgia'], 'விஜய் சேதுபதி, திரிஷா', 'சி. பிரேம் குமார்', 'U'],
  ['கடைசி விவசாயி மண்', 'Kadaisi Vivasayi', 2022, 'movie', ['Rural', 'Indie'], 'நல்லாண்டி, விஜய் சேதுபதி', 'மணிகண்டன்', 'U'],
  ['விசாரணை கோப்பு', 'Visaranai File', 2016, 'movie', ['Thriller', 'Crime'], 'தினேஷ், சமுத்திரக்கனி', 'வெற்றிமாறன்', 'A'],
  ['விக்ரம் வேதா புதிர்', 'Vikram Vedha', 2017, 'movie', ['Action', 'Thriller'], 'மாதவன், விஜய் சேதுபதி', 'புஷ்கர்-காயத்ரி', 'UA'],
  ['மாநகரம் இரவு', 'Maanagaram Night', 2017, 'movie', ['Thriller', 'Hyperlink'], 'ஸ்ரீ, சந்தீப் கிஷன்', 'லோகேஷ் கனகராஜ்', 'UA'],
  ['கைதி லாரி', 'Kaithi Lorry', 2019, 'movie', ['Action', 'Thriller'], 'கார்த்தி, நரேன்', 'லோகேஷ் கனகராஜ்', 'UA'],
  ['சர்பட்டா பரம்பரை', 'Sarpatta Parambarai', 2021, 'movie', ['Sports', 'Period'], 'ஆர்யா, பசுபதி', 'பா. ரஞ்சித்', 'UA'],
  ['மண்டேலா வாக்கு', 'Mandela Vote', 2021, 'movie', ['Satire', 'Comedy'], 'யோகி பாபு, ஷீலா', 'மடோன் அஸ்வின்', 'U'],
  ['கர்ணன் குதிரை', 'Karnan Kudhirai', 2021, 'movie', ['Drama', 'Folk'], 'தனுஷ், ரஜிஷா விஜயன்', 'மாரி செல்வராஜ்', 'UA'],
  ['லப்பர் பந்து', 'Lubber Pandhu', 2024, 'movie', ['Sports', 'Comedy'], 'ஹரிஷ் கல்யாண், அட்டகத்தி தினேஷ்', 'தமிழரசன் பச்சமுத்து', 'U'],
  ['மகாராஜா லட்சுமி', 'Maharaja Lakshmi', 2024, 'movie', ['Thriller', 'Mystery'], 'விஜய் சேதுபதி, அனுராக் காஷ்யப்', 'நித்திலன் சாமிநாதன்', 'UA'],
  ['மெய்யழகன் தஞ்சை', 'Meiyazhagan Thanjai', 2024, 'movie', ['Drama', 'Family'], 'கார்த்தி, அரவிந்த் சாமி', 'சி. பிரேம் குமார்', 'U'],
  ['கொட்டுக்காளி மௌனம்', 'Kottukkaali', 2024, 'movie', ['Indie', 'Festival'], 'சூரி, அன்னா பென்', 'பி.எஸ். வினோத்ராஜ்', 'U'],
  ['அமரன் காஷ்மீர்', 'Amaran Tribute', 2024, 'movie', ['Biopic', 'Drama'], 'சிவகார்த்திகேயன், சாய் பல்லவி', 'ராஜ்குமார் பெரியசாமி', 'UA'],
  ['ராயன் சகோதரர்கள்', 'Raayan Brothers', 2024, 'movie', ['Action', 'Drama'], 'தனுஷ், துஷாரா விஜயன்', 'தனுஷ்', 'A'],
  ['மயிலாப்பூர் மர்மம்', 'Mylapore Marmam', 2024, 'series', ['Mystery', 'Crime'], 'பிரசன்னா, வாணி போஜன்', 'அருண் குமார்', 'UA'],
  ['சுழல் திருவிழா', 'Suzhal Thiruvizha', 2022, 'series', ['Thriller', 'Folk'], 'கதிர், ஐஸ்வர்யா ராஜேஷ்', 'பிரம்மா-அனுசரண்', 'UA'],
  ['விலங்கு காவல்', 'Vilangu Kaval', 2022, 'series', ['Crime', 'Police'], 'விமல், பால சரவணன்', 'பிரசாந்த் பாண்டியராஜ்', 'UA'],
  ['வடபழனி ஸ்டுடியோ', 'Vadapalani Studio', 2024, 'series', ['Comedy', 'Cinema'], 'கலைராணி, அசோக் செல்வன்', 'மித்ரன் ஜவஹர்', 'U'],
  ['தூத்துக்குடி உப்பு', 'Thoothukudi Uppu', 2023, 'series', ['Drama', 'Coastal'], 'கலைஅரசன், ரம்யா நம்பீசன்', 'லெனின் பாரதி', 'UA'],
  ['நெல்லை எக்ஸ்பிரஸ்', 'Nellai Express', 2024, 'series', ['Family', 'Drama'], 'பசுபதி, ரோகிணி', 'பாலாஜி சக்திவேல்', 'U'],
  ['கோவை தேநீர் கடை', 'Kovai Tea Kadai', 2023, 'series', ['Comedy', 'Slice of Life'], 'சதீஷ், பிரியா பவானி சங்கர்', 'ராதா மோகன்', 'U'],
  ['புதுச்சேரி அலை', 'Puducherry Alai', 2025, 'series', ['Romance', 'Coastal'], 'கௌதம் கார்த்திக், துஷாரா', 'செழியன்', 'U'],
  ['குடை மழை', 'Kudai Mazhai', 2024, 'short', ['Short Film', 'Drama'], 'மணிகண்டன், கௌரி கிஷன்', 'நலன் குமாரசாமி', 'U'],
  ['கடைசி பேருந்து', 'Kadaisi Perundhu', 2023, 'short', ['Short Film', 'Romance'], 'அர்ஜுன் தாஸ், சஞ்சனா', 'ஹலிதா ஷமீம்', 'U'],
  ['மெரினா பெஞ்ச்', 'Marina Bench', 2024, 'short', ['Short Film', 'Comedy'], 'முனிஷ்காந்த், காளி வெங்கட்', 'பாலாஜி மோகன்', 'U'],
  ['ரயில் சிநேகிதம்', 'Rail Snegitham', 2023, 'short', ['Short Film', 'Drama'], 'ஆதவ் கண்ணதாசன், வித்யா', 'விக்ரம் சுகுமாரன்', 'U'],
  ['பழைய புத்தகம்', 'Pazhaiya Puthagam', 2024, 'short', ['Short Film', 'Mystery'], 'கிஷோர், அஞ்சலி', 'ராம்', 'UA'],
  ['சென்னை ஆட்டோ', 'Chennai Auto', 2025, 'short', ['Short Film', 'Docu'], 'சார்லி, ரோபோ சங்கர்', 'ராஜு முருகன்', 'U'],
  ['கரிசல் மழை', 'Karisal Mazhai', 2022, 'short', ['Short Film', 'Rural'], 'குரு சோமசுந்தரம்', 'மாரி செல்வராஜ்', 'U'],
  ['பூங்கொடி தையல்', 'Poongodi Thaiyal', 2024, 'short', ['Short Film', 'Indie'], 'ரேவதி, ஊர்வசி', 'சுதா கொங்கரா', 'U'],
  ['தென்காசி கதைகள்', 'Tenkasi Kadhaigal', 2025, 'podcast', ['Storytelling', 'Folklore'], 'எஸ். ராமகிருஷ்ணன்', 'சங்கம் ஆடியோ', 'U'],
  ['பொன்னியின் செல்வன் ஒலி', 'Ponniyin Selvan Oli', 2024, 'audiobook', ['History', 'Literature'], 'கல்கி கிருஷ்ணமூர்த்தி', 'பாம்பே ஜெயஸ்ரீ & குழு', 'U'],
  ['திருக்குறள் சிந்தனை', 'Thirukkural Sindhanai', 2024, 'podcast', ['Philosophy', 'Culture'], 'சாலமன் பாப்பையா', 'குறள் வானொலி', 'U'],
  ['சங்க இலக்கிய உலா', 'Sangam Literature Walk', 2025, 'podcast', ['Poetry', 'History'], 'சுகி சிவம்', 'தமிழ் மரபு', 'U'],
  ['சென்னை சினிமா வரலாறு', 'Chennai Cinema History', 2024, 'podcast', ['Cinema', 'Documentary'], 'தியோடர் பாஸ்கரன்', 'மெட்ராஸ் டாக்கீஸ் ஒலி', 'U'],
  ['சிவகாமியின் சபதம்', 'Sivakamiyin Sabatham', 2023, 'audiobook', ['History', 'Classic'], 'கல்கி கிருஷ்ணமூர்த்தி', 'மயிலாப்பூர் குரல்', 'U'],
  ['வேள்பாரி காவியம்', 'Velpari Kaaviyam', 2024, 'audiobook', ['Epic', 'Nature'], 'சு. வெங்கடேசன்', 'மதுரை ஒலிப்பதிவு', 'U'],
  ['அறிவியல் தமிழ்', 'Ariviyal Tamil', 2025, 'podcast', ['Science', 'Space'], 'மயில்சாமி அண்ணாதுரை', 'இஸ்ரோ தமிழ்', 'U'],
  ['இளையராஜா ராகப் பயணம்', 'Ilaiyaraaja Raga Journey', 2024, 'podcast', ['Music', 'Analysis'], 'சாருகேசி', 'ராகம் FM', 'U'],
  ['மருதமலை நாட்டுப்புறம்', 'Marudhamalai Folk Lore', 2023, 'podcast', ['Folk', 'Heritage'], 'விஜயலட்சுமி நவநீதகிருஷ்ணன்', 'கிராமிய ஒலி', 'U'],
  ['கடலோரக் கவிதைகள்', 'Kadalora Kavithaigal', 1986, 'movie', ['Romance', 'Classic'], 'சத்யராஜ், ரேகா', 'பாரதிராஜா', 'U'],
  ['முதல் மரியாதை', 'Mudhal Mariyadhai', 1985, 'movie', ['Drama', 'Classic'], 'சிவாஜி கணேசன், ராதா', 'பாரதிராஜா', 'U'],
  ['தென்னாலி சிரிப்பு', 'Thenali Sirippu', 2000, 'movie', ['Comedy', 'Classic'], 'கமல்ஹாசன், ஜோதிகா, ஜெயராம்', 'கே.எஸ். ரவிக்குமார்', 'U'],
  ['மைக்கேல் மதன காமராஜன்', 'Michael Madana Kama Rajan', 1990, 'movie', ['Comedy', '90s', 'Classic'], 'கமல்ஹாசன், ஊர்வசி, குஷ்பு', 'சிங்கீதம் சீனிவாச ராவ்', 'U'],
  ['சதிலீலாவதி கலாட்டா', 'Sathi Leelavathi', 1995, 'movie', ['Comedy', '90s'], 'கமல்ஹாசன், ரமேஷ் அரவிந்த், கோவை சரளா', 'பாலு மகேந்திரா', 'U'],
  ['மூன்றாம் பிறை', 'Moondram Pirai', 1982, 'movie', ['Drama', 'Classic'], 'கமல்ஹாசன், ஸ்ரீதேவி', 'பாலு மகேந்திரா', 'U'],
];

export const SEED_MEDIA: MediaItem[] = [
  ...CORE_MOVIES.map((m, i) => ({
    ...m,
    language: 'Tamil' as const,
    accentColor: PALETTE[i % PALETTE.length],
    sourcesCount: i < 3 ? 3 : 2,
    qualities: ['1080p', '720p', '480p'] as MediaItem['qualities'],
    episodes:
      m.kind === 'series'
        ? [
            { id: `${m.id}-e1`, season: 1, episode: 1, titleTa: 'பகுதி 1: ஆலய மணி', titleEn: 'Ep 1: Temple Bell', durationSec: 2520, synopsisTa: 'மயிலாப்பூர் தெருவில் முதல் தடயம் கிடைக்கிறது.' },
            { id: `${m.id}-e2`, season: 1, episode: 2, titleTa: 'பகுதி 2: பழைய கடிதம்', titleEn: 'Ep 2: Old Letter', durationSec: 2680, synopsisTa: 'முப்பது ஆண்டு ரகசியம் வெளிச்சத்துக்கு வருகிறது.' },
            { id: `${m.id}-e3`, season: 1, episode: 3, titleTa: 'பகுதி 3: நள்ளிரவு சாட்சி', titleEn: 'Ep 3: Midnight Witness', durationSec: 2810, synopsisTa: 'இறுதித் திருப்பம் அனைவரையும் அதிர வைக்கிறது.' },
          ]
        : undefined,
  })),
  ...EXTRA_TAMIL_MOVIES.map((row, idx) => {
    const [titleTa, titleEn, year, kind, genres, castStr, director, ageRating] = row;
    const id = `${kind.slice(0, 3)}-${String(idx + 11).padStart(3, '0')}`;
    const durationSec =
      kind === 'movie'
        ? 7200 + (idx % 5) * 480
        : kind === 'series'
        ? 2400
        : kind === 'short'
        ? 960 + (idx % 4) * 240
        : kind === 'podcast'
        ? 2100 + (idx % 3) * 450
        : 5400;
    return {
      id,
      titleTa,
      titleEn,
      kind,
      year,
      durationSec,
      rating: Number((7.8 + ((idx * 7) % 15) / 10).toFixed(1)),
      ageRating,
      language: 'Tamil' as const,
      genres,
      cast: castStr.split(',').map((s) => s.trim()),
      director,
      synopsisTa: `${titleTa} (${year}) — ${director} இயக்கத்தில் ${genres.join(', ')} வகை தமிழ் படைப்பு.`,
      synopsisEn: `${titleEn} (${year}) — Tamil ${kind} directed by ${director} featuring ${castStr}.`,
      posterUrl:
        kind === 'podcast' || kind === 'audiobook'
          ? '/images/podcast_tamil_studio.jpg'
          : idx % 7 === 0
          ? '/images/poster_drama_madurai.jpg'
          : idx % 9 === 0
          ? '/images/poster_thriller_kaveri.jpg'
          : undefined,
      accentColor: PALETTE[(idx + 2) % PALETTE.length],
      sourcesCount: 2 + (idx % 2),
      qualities: ['1080p', '720p', '480p'] as MediaItem['qualities'],
      episodes:
        kind === 'series'
          ? [
              { id: `${id}-e1`, season: 1, episode: 1, titleTa: 'அத்தியாயம் 1: தொடக்கம்', titleEn: 'Episode 1: Beginning', durationSec: 2400, synopsisTa: 'கதைக் களம் அறிமுகம்.' },
              { id: `${id}-e2`, season: 1, episode: 2, titleTa: 'அத்தியாயம் 2: முடிச்சு', titleEn: 'Episode 2: The Twist', durationSec: 2540, synopsisTa: 'புதிய சிக்கல்கள் உருவாகின்றன.' },
              { id: `${id}-e3`, season: 1, episode: 3, titleTa: 'அத்தியாயம் 3: தீர்வு', titleEn: 'Episode 3: Resolution', durationSec: 2700, synopsisTa: 'உண்மை வெளிப்படுகிறது.' },
            ]
          : undefined,
    };
  }),
];

export const SEED_PROVIDERS: ProviderManifest[] = [];

export const SEED_SOURCES: SourceStream[] = SEED_MEDIA.flatMap((m, idx) => {
  const taSub = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\n${m.titleTa} — தமிழ் ஒலிப்பதிவு\n\n00:00:05.000 --> 00:00:09.000\nஇயக்கம்: ${m.director}\n\n00:00:09.500 --> 00:00:14.000\nSPIDY STREAM தமிழ் சினிமா`;
  const q1 = idx % 2 === 0 ? ('1080p' as const) : ('720p' as const);
  return [
    {
      id: `src-${m.id}-1`,
      mediaId: m.id,
      providerId: 'spidy-cinema-resolver',
      providerName: 'Archive.org / Public Cinema',
      url: `archive://search/${encodeURIComponent(m.titleEn)}`,
      type: 'mp4',
      quality: q1,
      language: 'Tamil',
      reliabilityScore: 95,
      label: `${q1} · Web Stream Resolver`,
      subtitles: [{ id: `sub-${m.id}-ta`, label: 'தமிழ் (Tamil)', language: 'ta', content: taSub }],
    },
    {
      id: `src-${m.id}-2`,
      mediaId: m.id,
      providerId: 'spidy-mirror',
      providerName: 'SPIDY Offline Audio/Visual',
      url: `synthetic://${m.id}-mirror`,
      type: 'synthetic',
      quality: '720p',
      language: 'Tamil',
      reliabilityScore: 90,
      label: '720p · Offline Preview',
      subtitles: [{ id: `sub-${m.id}-ta2`, label: 'தமிழ் (Tamil)', language: 'ta', content: taSub }],
    },
  ];
});

// 126 Tamil music & audio tracks across cinema, indie, devotional, folk, podcast, audiobook
const TAMIL_TRACK_SEEDS: Array<[string, string, string, string, TrackCategory, number, number, TrackItem['synthScale']]> = [
  ['தென்றல் வந்து தீண்டும்போது', 'Thendral Vandhu Theendum', 'இளையராஜா & எஸ். ஜானகி', 'அவதாரம்', 'cinema', 1995, 258, 'carnatic'],
  ['கண்ணே கலைமானே', 'Kanne Kalaimaane', 'கே.ஜே. யேசுதாஸ்', 'மூன்றாம் பிறை', 'cinema', 1982, 262, 'carnatic'],
  ['முன்பே வா என் அன்பே வா', 'Munbe Vaa En Anbe Vaa', 'ஏ.ஆர். ரஹ்மான், ஸ்ரேயா கோஷல்', 'சில்லுனு ஒரு காதல்', 'cinema', 2006, 358, 'indie'],
  ['என்ஜாய் எஞ்சாமி', 'Enjoy Enjaami', 'தீ, அறிவு, சந்தோஷ் நாராயணன்', 'மாஜா இன்டீ', 'indie', 2021, 232, 'folk'],
  ['கச்சி சேர', 'Katchi Sera', 'சாய் அபயங்கர்', 'தமிழ் இன்டீ 2024', 'indie', 2024, 184, 'indie'],
  ['ஆசை கூட', 'Aasa Kooda', 'சாய் அபயங்கர், சாய் ஸ்மிருதி', 'தமிழ் இன்டீ 2024', 'indie', 2024, 215, 'indie'],
  ['கற்பூர நாயகியே', 'Karpoora Nayagiye', 'எல்.ஆர். ஈஸ்வரி', 'அம்மன் பக்திப் பாடல்கள்', 'devotional', 1988, 290, 'devotional'],
  ['உள்ளம் உருகுதய்யா', 'Ullam Urugudhaiya', 'டி.எம். சௌந்தரராஜன்', 'முருகன் கானம்', 'devotional', 1972, 245, 'devotional'],
  ['வண்ணம் கொண்ட வெண்ணிலவே', 'Vannam Konda Vennilave', 'எஸ்.பி. பாலசுப்ரமணியம்', 'சிகரம்', 'cinema', 1991, 274, 'carnatic'],
  ['மழைக் குருவி', 'Mazhai Kuruvi', 'ஏ.ஆர். ரஹ்மான்', 'செக்கச் சிவந்த வானம்', 'cinema', 2018, 348, 'indie'],
  ['அகநக', 'Aga Naga', 'ஏ.ஆர். ரஹ்மான், சக்திஸ்ரீ கோபாலன்', 'பொன்னியின் செல்வன் 2', 'cinema', 2023, 246, 'carnatic'],
  ['காட்டுப்பயலே', 'Kaattupayale', 'தீ, ஜி.வி. பிரகாஷ்', 'சூரரைப் போற்று', 'cinema', 2020, 248, 'folk'],
  ['மருதமலை மாமணியே', 'Marudhamalai Mamaniye', 'மதுரை சோமு', 'தெய்வம்', 'devotional', 1972, 310, 'devotional'],
  ['தஞ்சாவூர் மண்ணெடுத்து', 'Thanjavur Manneduthu', 'கிருஷ்ணராஜ், ஹரிணி', 'பொற்காலம்', 'folk', 1997, 286, 'folk'],
  ['மல்லிப்பூ', 'Mallipoo', 'மதுஸ்ரீ, ஏ.ஆர். ரஹ்மான்', 'வெந்து தணிந்தது காடு', 'cinema', 2022, 245, 'folk'],
  ['நீ பார்த்த பார்வைக்கொரு நன்றி', 'Nee Partha Parvaikkoru', 'ஹரிஹரன், ஆஷா போஸ்லே', 'ஹே ராம்', 'cinema', 2000, 260, 'carnatic'],
  ['நறுமுகையே நறுமுகையே', 'Narumugaiye', 'உன்னிகிருஷ்ணன், பாம்பே ஜெயஸ்ரீ', 'இருவர்', 'cinema', 1997, 368, 'carnatic'],
  ['உசுரே போகுதே', 'Usure Pogudhey', 'கார்த்திக்', 'ராவணன்', 'cinema', 2010, 364, 'indie'],
  ['காற்றில் வரும் கீதம்', 'Kaatril Varum Geetham', 'ஹரிஹரன், பவதாரிணி', 'ஒரு நாள் ஒரு கனவு', 'cinema', 2005, 294, 'carnatic'],
  ['வெண்ணிலவே வெண்ணிலவே', 'Vennilave Vennilave', 'ஹரிஹரன், சாதனா சர்கம்', 'மின்சார கனவு', 'cinema', 1997, 344, 'carnatic'],
  ['கிராமத்து ராகம்', 'Gramathu Ragam', 'விஜயலட்சுமி நவநீதகிருஷ்ணன்', 'நாட்டுப்புறத் தொகுப்பு', 'folk', 2004, 238, 'folk'],
];

const EXTRA_PREFIXES = [
  'காவேரி', 'மதுரை', 'சென்னை', 'தஞ்சை', 'நெல்லை', 'குமரி', 'கொங்கு', 'மருதம்', 'குறிஞ்சி', 'முல்லை',
  'நெய்தல்', 'பாலை', 'வைகை', 'பொருநை', 'பொதிகை', 'நீலகிரி', 'மயிலை', 'திருச்சி', 'காரைக்குடி', 'ஈரோடு',
  'தென்காசி', 'சேலம்', 'வேலூர்', 'தூத்துக்குடி', 'பழனி', 'சிதம்பரம்', 'ராமேஸ்வரம்', 'கும்பகோணம்',
];

const EXTRA_NOUNS = [
  'தென்றல்', 'மழை', 'நிலா', 'இசை', 'ராகம்', 'குரல்', 'காலை', 'மாலை', 'பூங்காற்று', 'அலை',
  'கவிதை', 'நதி', 'விளக்கு', 'மல்லிகை',
];

const ARTISTS = [
  'இளையராஜா', 'ஏ.ஆர். ரஹ்மான்', 'சந்தோஷ் நாராயணன்', 'யுவன் சங்கர் ராஜா', 'அனிருத் ரவிச்சந்தர்',
  'ஜி.வி. பிரகாஷ் குமார்', 'பிரதீப் குமார்', 'சக்திஸ்ரீ கோபாலன்', 'தீ', 'அறிவு', 'சின்மயி', 'ஹரிஹரன்',
];

const CATEGORIES: TrackCategory[] = ['cinema', 'indie', 'devotional', 'folk', 'podcast', 'audiobook'];
const SCALES: Array<TrackItem['synthScale']> = ['carnatic', 'indie', 'devotional', 'folk', 'ambient'];

export const SEED_TRACKS: TrackItem[] = Array.from({ length: 126 }, (_, i) => {
  if (i < TAMIL_TRACK_SEEDS.length) {
    const [titleTa, titleEn, artist, album, category, year, durationSec, synthScale] = TAMIL_TRACK_SEEDS[i];
    return {
      id: `trk-${String(i + 1).padStart(3, '0')}`,
      titleTa,
      titleEn,
      artist,
      album,
      category,
      year,
      durationSec,
      language: 'Tamil',
      coverUrl:
        category === 'podcast' || category === 'audiobook'
          ? '/images/podcast_tamil_studio.jpg'
          : category === 'indie'
          ? '/images/album_tamil_indie.jpg'
          : i % 5 === 0
          ? '/images/poster_drama_madurai.jpg'
          : '/images/album_tamil_indie.jpg',
      accentColor: i % 2 === 0 ? '#F59E0B' : '#16A34A',
      streamUrl: `synthetic://track-${i + 1}`,
      bitrateKbps: 320,
      sizeBytes: Math.round((durationSec * 320 * 1000) / 8),
      bpm: 84 + (i % 5) * 12,
      synthScale,
      lrcLyrics: `[00:00.00] ${titleTa}\n[00:04.00] பாடியவர்: ${artist}\n[00:08.50] காற்றில் கலக்கும் தமிழ் இசை அலைகள்\n[00:13.00] தென்றல் போலத் தாலாட்டும் ராகம்\n[00:18.00] மனதை நனைக்கும் மழைத்துளி ஓசை\n[00:23.00] SPIDY STREAM தமிழ் ஒலி`,
    };
  }
  const p = EXTRA_PREFIXES[i % EXTRA_PREFIXES.length];
  const n = EXTRA_NOUNS[(i * 3) % EXTRA_NOUNS.length];
  const cat = CATEGORIES[i % CATEGORIES.length];
  const artist = ARTISTS[i % ARTISTS.length];
  const dur = 180 + (i % 8) * 25;
  return {
    id: `trk-${String(i + 1).padStart(3, '0')}`,
    titleTa: `${p} ${n}`,
    titleEn: `Tamil Melody ${i + 1}`,
    artist,
    album: `${p} தொகுப்பு`,
    category: cat,
    year: 1990 + (i % 35),
    durationSec: dur,
    language: 'Tamil',
    coverUrl:
      cat === 'podcast' || cat === 'audiobook'
        ? '/images/podcast_tamil_studio.jpg'
        : i % 3 === 0
        ? '/images/album_tamil_indie.jpg'
        : undefined,
    accentColor: PALETTE[i % PALETTE.length],
    streamUrl: `synthetic://track-${i + 1}`,
    bitrateKbps: i % 3 === 0 ? 320 : 192,
    sizeBytes: Math.round((dur * 256 * 1000) / 8),
    bpm: 78 + (i % 7) * 10,
    synthScale: SCALES[i % SCALES.length],
    lrcLyrics: `[00:00.00] ${p} ${n}\n[00:04.50] இசை: ${artist}\n[00:09.00] தமிழுக்கு அமுதென்று பேர்\n[00:14.00] இரவு வானில் ஒளிரும் இசை நதி`,
  };
});

export const SEED_PLAYLISTS: PlaylistItem[] = [
  {
    id: 'pl-tamil-hits',
    nameTa: 'சென்னை இரவு மழை',
    nameEn: 'Chennai Night Rain',
    description: 'Melodic Tamil cinema & lo-fi rain classics.',
    trackIds: SEED_TRACKS.slice(0, 12).map((t) => t.id),
    coverUrl: '/images/hero_tamil_cinema.jpg',
    accentColor: '#16A34A',
    isSystem: true,
    createdAt: Date.now(),
  },
  {
    id: 'pl-tamil-indie',
    nameTa: 'சுயாதீன தமிழ் இசை',
    nameEn: 'Tamil Indie Essentials',
    description: 'Independent Tamil voices, folk fusion & synth-veena.',
    trackIds: SEED_TRACKS.filter((t) => t.category === 'indie').slice(0, 14).map((t) => t.id),
    coverUrl: '/images/album_tamil_indie.jpg',
    accentColor: '#F59E0B',
    isSystem: true,
    createdAt: Date.now(),
  },
  {
    id: 'pl-devotional-dawn',
    nameTa: 'காலை பக்தி & நாட்டுப்புறம்',
    nameEn: 'Dawn Devotional & Folk',
    description: 'Traditional Tamil devotional hymns and gramiya folk.',
    trackIds: SEED_TRACKS.filter((t) => t.category === 'devotional' || t.category === 'folk').slice(0, 14).map((t) => t.id),
    coverUrl: '/images/poster_drama_madurai.jpg',
    accentColor: '#D97706',
    isSystem: true,
    createdAt: Date.now(),
  },
  {
    id: 'pl-podcasts',
    nameTa: 'தமிழ் பாட்காஸ்ட் தொகுப்பு',
    nameEn: 'Tamil Storytelling & Audio',
    description: 'Literature, history, and cinema stories in Tamil.',
    trackIds: SEED_TRACKS.filter((t) => t.category === 'podcast' || t.category === 'audiobook').slice(0, 12).map((t) => t.id),
    coverUrl: '/images/podcast_tamil_studio.jpg',
    accentColor: '#0D9488',
    isSystem: true,
    createdAt: Date.now(),
  },
];
