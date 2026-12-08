/* Fluffed queue: settings shared by every queue screen.
   Hand-written (not produced by build/build.py). */
window.FQ = window.FQ || {};
(function () {
  // Opening hours per weekday, Sunday first. null = closed that day.
  // Source: each branch's Google Maps listing, checked 8 Dec 2026.
  // If hours change, update them here AND in the database (queue-db/schema.sql seeds them).
  const daily = (o, c) => [[o, c], [o, c], [o, c], [o, c], [o, c], [o, c], [o, c]];

  FQ.config = {
    // Where the customer page lives. The QR codes in qr/ encode this + "?b=<branch id>".
    publicBase: 'https://zebwan.github.io/fluffed-cafe/queue/',
    timezone: 'Asia/Kuala_Lumpur',

    // Live database (Supabase). Empty url = preview mode (data stays in this browser).
    backend: {
      url: 'https://vxhdczcpeiwpleflkkzw.supabase.co',
      // Publishable key: made to be public. The database only answers through the fq_* functions.
      key: 'sb_publishable_pKKZJ5MyVj7ci6cddIzuAg_N6_yhWd6'
    },

    // Table sizes. Each size has its own line, so a table for two can be filled
    // without making a pair wait behind a party of eight.
    // mins = starting guess for minutes per group, until the day has real numbers.
    sizes: [
      { letter: 'A', label: '1–2', min: 1, max: 2, mins: 6 },
      { letter: 'B', label: '3–4', min: 3, max: 4, mins: 8 },
      { letter: 'C', label: '5+', min: 5, max: 99, mins: 12 }
    ],
    maxPax: 12,

    // Online queue window, unless a branch sets its own:
    // opens when the café opens, stops taking new names 45 min before closing.
    // nearMins: when a group's estimated wait drops to this, they get the "almost ready" alert
    //           (on their page, and staff get a one-tap WhatsApp reminder).
    // holdMins: a called table is held this long from the first call, then released automatically.
    // The database has the same numbers per branch (fq.branches near_mins, hold_mins).
    queue: { earlyJoinMins: 0, lastJoinMins: 45, nearMins: 15, holdMins: 30 },

    branches: [
      {
        id: 'paramount', name: 'Taman Paramount', area: 'Petaling Jaya',
        address: '55, Jalan 20/7, Taman Paramount, 46300 Petaling Jaya',
        phone: '012-730 1310', hours: daily('12:30', '22:30')
      },
      {
        id: 'sunway-mentari', name: 'Sunway Mentari', area: 'Petaling Jaya',
        address: '28, Jalan PJS 8/4, Sunway Mentari, 46150 Petaling Jaya',
        phone: '012-277 3014', hours: daily('12:30', '22:30')
      },
      {
        id: 'desa-parkcity', name: 'Waterfront Desa ParkCity', area: 'Kuala Lumpur',
        address: 'FF-08, 1st Floor, The Waterfront, Desa ParkCity, 52200 Kuala Lumpur',
        phone: '012-648 4995',
        hours: [['09:30', '22:30'], ['11:00', '22:30'], ['11:00', '22:30'], ['11:00', '22:30'], ['11:00', '22:30'], ['11:00', '22:30'], ['09:30', '22:30']]
      },
      {
        id: 'petaling-street', name: 'Petaling Street', area: 'Kuala Lumpur',
        address: '14, Jalan Sultan, City Centre, 50000 Kuala Lumpur',
        phone: '012-855 5218',
        hours: [['11:00', '22:00'], ['11:30', '22:00'], ['11:30', '22:00'], ['11:30', '22:00'], ['11:30', '22:00'], ['11:00', '23:00'], ['11:00', '23:00']]
      },
      {
        id: 'sri-petaling', name: 'Sri Petaling', area: 'Kuala Lumpur',
        address: '8-G, Jalan Radin Bagus 8, Bandar Baru Sri Petaling, 57000 Kuala Lumpur',
        phone: '016-236 1668', hours: daily('12:30', '22:30')
      }
    ],

    // Staff sign in with a 6-digit PIN per branch (set in the database, see queue-db/).
    pinLength: 6,

    // Preview only: the staff PIN while there is no database.
    demo: { pin: '123456' }
  };
})();
