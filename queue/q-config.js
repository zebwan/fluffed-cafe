/* Fluffed queue: settings shared by every queue screen.
   Hand-written (not produced by build/build.py). */
window.FQ = window.FQ || {};
FQ.config = {
  // Where the customer page lives once deployed. The QR codes in qr/ encode this + "?b=<branch id>".
  publicBase: 'https://zebwan.github.io/fluffed-cafe/queue/',
  timezone: 'Asia/Kuala_Lumpur',

  // Table sizes. Each size has its own line, so a table for two can be filled
  // without making a pair wait behind a party of eight.
  // mins = starting guess for minutes per group, until the day has real numbers.
  sizes: [
    { letter: 'A', label: '1–2', min: 1, max: 2, mins: 6 },
    { letter: 'B', label: '3–4', min: 3, max: 4, mins: 8 },
    { letter: 'C', label: '5+', min: 5, max: 99, mins: 12 }
  ],
  maxPax: 12,

  branches: [
    {
      id: 'paramount',
      name: 'Taman Paramount',
      area: 'Petaling Jaya',
      address: '55, Jalan 20/7, Taman Paramount, PJ',
      hours: '12:30 pm to 10:30 pm',
      whatsapp: '60127301310'
    },
    {
      // Placeholder until the client confirms the branch list.
      id: 'branch-2',
      name: 'Second branch',
      area: 'Name and address to confirm',
      address: '',
      hours: '',
      whatsapp: '60127301310'
    }
  ],

  // Preview only: the data stays in this browser and the staff PIN is fixed.
  demo: { pin: '1234' }
};
