export const crossings = [
  {
    id: "gj-bardoli-mandvi",
    name: "Bardoli - Mandvi Road Gate",
    city: "Bardoli",
    state: "Gujarat",
    zone: "Western Railway",
    route: "Bardoli to Mandvi",
    sourceType: "manual",
    status: "open",
    lastUpdated: "2026-03-25T11:20:00+05:30",
    note: "Useful for village and market traffic going toward Mandvi.",
    schedules: [
      { start: "06:35", end: "06:50", label: "Morning local" },
      { start: "09:10", end: "09:24", label: "Intercity express" },
      { start: "18:12", end: "18:28", label: "Evening MEMU" }
    ]
  },
  {
    id: "mh-kalyan-shahad",
    name: "Kalyan - Shahad Level Crossing",
    city: "Kalyan",
    state: "Maharashtra",
    zone: "Central Railway",
    route: "Kalyan East connector road",
    sourceType: "sensor",
    status: "closed",
    lastUpdated: "2026-03-25T11:28:00+05:30",
    note: "Heavy suburban traffic. Alternate bridge advised when gate is closed.",
    schedules: [
      { start: "07:10", end: "07:24", label: "Suburban local cluster" },
      { start: "11:25", end: "11:37", label: "Express passage" },
      { start: "19:06", end: "19:22", label: "Peak hour train block" }
    ]
  },
  {
    id: "tn-villupuram-kandamangalam",
    name: "Villupuram - Kandamangalam Crossing",
    city: "Villupuram",
    state: "Tamil Nadu",
    zone: "Southern Railway",
    route: "Villupuram to Kandamangalam",
    sourceType: "schedule",
    status: "open",
    lastUpdated: "2026-03-25T10:55:00+05:30",
    note: "Schedule estimate only. Freight trains may change the actual gate time.",
    schedules: [
      { start: "08:00", end: "08:16", label: "Passenger service" },
      { start: "14:42", end: "14:58", label: "Goods train estimate" },
      { start: "20:20", end: "20:36", label: "Night passenger" }
    ]
  },
  {
    id: "up-lucknow-mohanlalganj",
    name: "Lucknow - Mohanlalganj Gate",
    city: "Lucknow",
    state: "Uttar Pradesh",
    zone: "Northern Railway",
    route: "Lucknow to Mohanlalganj",
    sourceType: "manual",
    status: "open",
    lastUpdated: "2026-03-25T11:05:00+05:30",
    note: "Good candidate for police and operator dashboard integration.",
    schedules: [
      { start: "06:58", end: "07:12", label: "Early commuter train" },
      { start: "12:18", end: "12:35", label: "Midday crossing block" },
      { start: "17:45", end: "18:02", label: "Evening route block" }
    ]
  },
  {
    id: "wb-bandel-naihati",
    name: "Bandel - Naihati Crossing",
    city: "Hooghly",
    state: "West Bengal",
    zone: "Eastern Railway",
    route: "Bandel connector road",
    sourceType: "sensor",
    status: "closed",
    lastUpdated: "2026-03-25T11:24:00+05:30",
    note: "Sensor verified status from barrier position.",
    schedules: [
      { start: "07:45", end: "08:01", label: "EMU service" },
      { start: "13:05", end: "13:17", label: "Mail express" },
      { start: "18:40", end: "18:54", label: "Rush hour service" }
    ]
  },
  {
    id: "br-patna-danapur",
    name: "Patna - Danapur Outer Gate",
    city: "Patna",
    state: "Bihar",
    zone: "East Central Railway",
    route: "Patna to Danapur service road",
    sourceType: "schedule",
    status: "open",
    lastUpdated: "2026-03-25T09:50:00+05:30",
    note: "Prediction-based until a local operator flow is connected.",
    schedules: [
      { start: "09:15", end: "09:29", label: "Intercity train" },
      { start: "15:32", end: "15:47", label: "Afternoon freight estimate" },
      { start: "21:10", end: "21:24", label: "Night passenger" }
    ]
  },
  {
    id: "rj-ajmer-kishangarh",
    name: "Ajmer - Kishangarh Road Gate",
    city: "Ajmer",
    state: "Rajasthan",
    zone: "North Western Railway",
    route: "Ajmer to Kishangarh highway crossing",
    sourceType: "manual",
    status: "open",
    lastUpdated: "2026-03-25T11:00:00+05:30",
    note: "Used by buses and long-distance vehicles, so alerts matter.",
    schedules: [
      { start: "05:55", end: "06:10", label: "Morning passenger" },
      { start: "13:48", end: "14:03", label: "Express crossing" },
      { start: "22:02", end: "22:18", label: "Late train passage" }
    ]
  },
  {
    id: "ka-hubballi-dharwad",
    name: "Hubballi - Dharwad City Gate",
    city: "Hubballi",
    state: "Karnataka",
    zone: "South Western Railway",
    route: "Hubballi to Dharwad urban road",
    sourceType: "sensor",
    status: "open",
    lastUpdated: "2026-03-25T11:30:00+05:30",
    note: "Ideal site for connected camera and barrier sensors.",
    schedules: [
      { start: "08:22", end: "08:36", label: "Urban rail service" },
      { start: "16:12", end: "16:26", label: "Freight corridor movement" },
      { start: "19:58", end: "20:12", label: "Evening passenger" }
    ]
  }
];
