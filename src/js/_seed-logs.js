// Legacy tutor baseline hours from the prior timesheet (added to new shift/outreach hours on the leaderboard).
// Note: "Nehemiah" (2 hrs) is merged into Nehemiah Shin (3 + 2 = 5 hrs); Jake Ryan and Andrew Ryan remain separate;
// the 2-hr "[Unknown tutor on cropped sheet]" line is omitted until assigned.
export const LEGACY_TUTOR_HOURS = [
  { name: "Finn Tofigh", hours: 13 },
  { name: "Avi Dhaliwal", hours: 9 },
  { name: "Tej Dhaliwal", hours: 9 },
  { name: "Somesh Ambarkar", hours: 5 },
  { name: "Jakub Halasko", hours: 5 },
  { name: "Nehemiah Shin", hours: 5 },
  { name: "Avi O.", hours: 4 },
  { name: "Sankarsh Velga", hours: 3.5 },
  { name: "Jacob Lee", hours: 3 },
  { name: "Reed Rimmer", hours: 2 },
  { name: "Johnanathan Kim", hours: 2 },
  { name: "Olivia Ahn", hours: 2 },
  { name: "Jake Ryan", hours: 2 },
  { name: "Andrew Ryan", hours: 2 },
  { name: "Joel Park", hours: 1 },
  { name: "Adil Ozturk", hours: 0.5 },
];

// Complete historical tutoring sessions (Sept 5 – Dec 13, 2026), shift attendance, and school outreach imported from Spark Tutoring's Google Sheet.
export const SEED_SESSION_LOGS = [
  {
    "id": "log_sheet_row_094",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Theos sister",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 990,
    "endMins": 1020,
    "startTime": "4:30 PM",
    "endTime": "5:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Sankarsh Velga",
        "hours": 0.5,
        "startMins": 990,
        "endMins": 1020
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000094000
  },
  {
    "id": "log_sheet_row_093",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Theo",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 990,
    "endMins": 1020,
    "startTime": "4:30 PM",
    "endTime": "5:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 990,
        "endMins": 1020
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000093000
  },
  {
    "id": "log_sheet_row_092",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Xavier",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Reed Rimmer",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000092000
  },
  {
    "id": "log_sheet_row_091",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Toni",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000091000
  },
  {
    "id": "log_sheet_row_090",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Olvier",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 990,
    "startTime": "4:00 PM",
    "endTime": "4:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 960,
        "endMins": 990
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000090000
  },
  {
    "id": "log_sheet_row_089",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Langston",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000089000
  },
  {
    "id": "log_sheet_row_088",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Kabir",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 990,
    "startTime": "4:00 PM",
    "endTime": "4:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 960,
        "endMins": 990
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000088000
  },
  {
    "id": "log_sheet_row_087",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Zewid",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000087000
  },
  {
    "id": "log_sheet_row_086",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Bizen",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000086000
  },
  {
    "id": "log_sheet_row_085",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Arujun",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "English / Reading",
    "startMins": 900,
    "endMins": 930,
    "startTime": "3:00 PM",
    "endTime": "3:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Reed Rimmer",
        "hours": 0.5,
        "startMins": 900,
        "endMins": 930
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000085000
  },
  {
    "id": "log_sheet_row_084",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Anad",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 990,
    "startTime": "2:30 PM",
    "endTime": "4:30 PM",
    "durationHours": 2.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 2.0,
        "startMins": 870,
        "endMins": 990
      },
      {
        "name": "Sankarsh Velga",
        "hours": 2.0,
        "startMins": 870,
        "endMins": 990
      }
    ],
    "totalHours": 4.0,
    "notes": "",
    "createdAt": 1700000084000
  },
  {
    "id": "log_sheet_row_083",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Sahar",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 870,
    "startTime": "2:00 PM",
    "endTime": "2:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000083000
  },
  {
    "id": "log_sheet_row_082",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Elijah",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000082000
  },
  {
    "id": "log_sheet_row_081",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Cavion",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 870,
    "startTime": "2:00 PM",
    "endTime": "2:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Tej Dhaliwal",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000081000
  },
  {
    "id": "log_sheet_row_080",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Gavin",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 810,
    "endMins": 840,
    "startTime": "1:30 PM",
    "endTime": "2:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 810,
        "endMins": 840
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000080000
  },
  {
    "id": "log_sheet_row_079",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Declan",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 810,
    "endMins": 840,
    "startTime": "1:30 PM",
    "endTime": "2:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Tej Dhaliwal",
        "hours": 0.5,
        "startMins": 810,
        "endMins": 840
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000079000
  },
  {
    "id": "log_sheet_row_078",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Lisa",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 810,
    "startTime": "1:00 PM",
    "endTime": "1:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 780,
        "endMins": 810
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000078000
  },
  {
    "id": "log_sheet_row_077",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-13",
    "studentName": "Ian",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000077000
  },
  {
    "id": "log_sheet_row_076",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-06",
    "studentName": "Olivia",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 990,
    "endMins": 1020,
    "startTime": "4:30 PM",
    "endTime": "5:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 990,
        "endMins": 1020
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000076000
  },
  {
    "id": "log_sheet_row_075",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-06",
    "studentName": "Toni",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Colin Campbell",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000075000
  },
  {
    "id": "log_sheet_row_074",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-06",
    "studentName": "Langston",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Colin Campbell",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000074000
  },
  {
    "id": "log_sheet_row_073",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-06",
    "studentName": "Mila Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Colin Campbell",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000073000
  },
  {
    "id": "log_sheet_row_072",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-06",
    "studentName": "Katie Dunne",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000072000
  },
  {
    "id": "log_sheet_row_071",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-06",
    "studentName": "Arjun Grover",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 930,
    "startTime": "3:00 PM",
    "endTime": "3:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 0.5,
        "startMins": 900,
        "endMins": 930
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000071000
  },
  {
    "id": "log_sheet_row_070",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-06",
    "studentName": "Sai Arjun",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 960,
    "startTime": "2:30 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.5,
        "startMins": 870,
        "endMins": 960
      }
    ],
    "totalHours": 1.5,
    "notes": "",
    "createdAt": 1700000070000
  },
  {
    "id": "log_sheet_row_069",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-05",
    "studentName": "Elijah P",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      },
      {
        "name": "Brady Lin",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000069000
  },
  {
    "id": "log_sheet_row_068",
    "type": "session_log",
    "imported": true,
    "date": "2026-12-05",
    "studentName": "Melissa Zelaya",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      },
      {
        "name": "Brady Lin",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000068000
  },
  {
    "id": "log_sheet_row_067",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-26",
    "studentName": "Zachary Pan",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 900,
    "startTime": "2:30 PM",
    "endTime": "3:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 0.5,
        "startMins": 870,
        "endMins": 900
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000067000
  },
  {
    "id": "log_sheet_row_066",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-26",
    "studentName": "Elijah Gunburg",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 900,
    "startTime": "2:30 PM",
    "endTime": "3:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 0.5,
        "startMins": 870,
        "endMins": 900
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000066000
  },
  {
    "id": "log_sheet_row_065",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-26",
    "studentName": "Gavin kilroy",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000065000
  },
  {
    "id": "log_sheet_row_064",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-26",
    "studentName": "Elijah McCarthy",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000064000
  },
  {
    "id": "log_sheet_row_063",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-26",
    "studentName": "Arianna",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Jacob Lee",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000063000
  },
  {
    "id": "log_sheet_row_062",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-26",
    "studentName": "Ian",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Sam Patoski",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000062000
  },
  {
    "id": "log_sheet_row_061",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-21",
    "studentName": "Siraj Grover",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 930,
    "startTime": "3:00 PM",
    "endTime": "3:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Somesh Ambarkar",
        "hours": 0.5,
        "startMins": 900,
        "endMins": 930
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000061000
  },
  {
    "id": "log_sheet_row_060",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-21",
    "studentName": "Iva Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Sankarsh Velga",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000060000
  },
  {
    "id": "log_sheet_row_059",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-21",
    "studentName": "Sai Arjun Srinivassan",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 990,
    "startTime": "2:30 PM",
    "endTime": "4:30 PM",
    "durationHours": 2.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 2.0,
        "startMins": 870,
        "endMins": 990
      },
      {
        "name": "Somesh Ambarkar",
        "hours": 2.0,
        "startMins": 870,
        "endMins": 990
      }
    ],
    "totalHours": 4.0,
    "notes": "",
    "createdAt": 1700000059000
  },
  {
    "id": "log_sheet_row_058",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-21",
    "studentName": "Declan Kilroy",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Sam Patoski",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000058000
  },
  {
    "id": "log_sheet_row_057",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-21",
    "studentName": "Toni",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000057000
  },
  {
    "id": "log_sheet_row_056",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-21",
    "studentName": "Langston, Toni",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000056000
  },
  {
    "id": "log_sheet_row_055",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-17",
    "studentName": "Xavier Flinch",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 900,
    "startTime": "2:30 PM",
    "endTime": "3:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Jakub Halasko",
        "hours": 0.5,
        "startMins": 870,
        "endMins": 900
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 0.5,
        "startMins": 870,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000055000
  },
  {
    "id": "log_sheet_row_054",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-17",
    "studentName": "Elijah Grunburg",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 900,
    "startTime": "2:30 PM",
    "endTime": "3:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Brady Lin",
        "hours": 0.5,
        "startMins": 870,
        "endMins": 900
      },
      {
        "name": "Upraj Mata",
        "hours": 0.5,
        "startMins": 870,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000054000
  },
  {
    "id": "log_sheet_row_053",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-17",
    "studentName": "Zachary Grunburg",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 870,
    "startTime": "2:00 PM",
    "endTime": "2:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Brady Lin",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      },
      {
        "name": "Upraj Mata",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000053000
  },
  {
    "id": "log_sheet_row_052",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-17",
    "studentName": "Ariana browne",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 870,
    "startTime": "2:00 PM",
    "endTime": "2:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Jakub Halasko",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000052000
  },
  {
    "id": "log_sheet_row_051",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-17",
    "studentName": "gavin Kilroy",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 810,
    "startTime": "1:00 PM",
    "endTime": "1:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Brady Lin",
        "hours": 0.5,
        "startMins": 780,
        "endMins": 810
      },
      {
        "name": "Upraj Mata",
        "hours": 0.5,
        "startMins": 780,
        "endMins": 810
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000051000
  },
  {
    "id": "log_sheet_row_050",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-17",
    "studentName": "Declan Kilroy",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 810,
    "startTime": "1:00 PM",
    "endTime": "1:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Jakub Halasko",
        "hours": 0.5,
        "startMins": 780,
        "endMins": 810
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 0.5,
        "startMins": 780,
        "endMins": 810
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000050000
  },
  {
    "id": "log_sheet_row_049",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-14",
    "studentName": "Ellie Yoon",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000049000
  },
  {
    "id": "log_sheet_row_048",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-14",
    "studentName": "Ella Cho",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000048000
  },
  {
    "id": "log_sheet_row_047",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-14",
    "studentName": "Aiden Cho",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 960,
    "endMins": 1020,
    "startTime": "4:00 PM",
    "endTime": "5:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 1.0,
        "startMins": 960,
        "endMins": 1020
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000047000
  },
  {
    "id": "log_sheet_row_046",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-14",
    "studentName": "Melody woodson",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 930,
    "endMins": 960,
    "startTime": "3:30 PM",
    "endTime": "4:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Nehemiah Shin",
        "hours": 0.5,
        "startMins": 930,
        "endMins": 960
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000046000
  },
  {
    "id": "log_sheet_row_045",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-14",
    "studentName": "Iva Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      },
      {
        "name": "Nehemiah Shin",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000045000
  },
  {
    "id": "log_sheet_row_043",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Mila Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi O.",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      },
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      },
      {
        "name": "Jakub Halasko",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000043000
  },
  {
    "id": "log_sheet_row_042",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Sai A.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 930,
    "startTime": "2:30 PM",
    "endTime": "3:30 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Jakub Halasko",
        "hours": 1.0,
        "startMins": 870,
        "endMins": 930
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 870,
        "endMins": 930
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000042000
  },
  {
    "id": "log_sheet_row_041",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Dylan K.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 900,
    "startTime": "2:30 PM",
    "endTime": "3:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Jacob Lee",
        "hours": 0.5,
        "startMins": 870,
        "endMins": 900
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000041000
  },
  {
    "id": "log_sheet_row_040",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Devlin Kirby",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 845,
    "endMins": 890,
    "startTime": "2:05 PM",
    "endTime": "2:50 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Reed Rimmer",
        "hours": 1.0,
        "startMins": 845,
        "endMins": 890
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000040000
  },
  {
    "id": "log_sheet_row_039",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Liam B.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 870,
    "startTime": "2:00 PM",
    "endTime": "2:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Jacob Lee",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000039000
  },
  {
    "id": "log_sheet_row_038",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Lana B.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 870,
    "startTime": "2:00 PM",
    "endTime": "2:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Tej Dhaliwal",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000038000
  },
  {
    "id": "log_sheet_row_037",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Gavin King",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000037000
  },
  {
    "id": "log_sheet_row_036",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Arjun",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 810,
    "endMins": 900,
    "startTime": "1:30 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Reed Rimmer",
        "hours": 1.5,
        "startMins": 810,
        "endMins": 900
      },
      {
        "name": "Brady Lin",
        "hours": 1.5,
        "startMins": 810,
        "endMins": 900
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000036000
  },
  {
    "id": "log_sheet_row_035",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Zachary",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000035000
  },
  {
    "id": "log_sheet_row_034",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Yom",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 810,
    "startTime": "1:00 PM",
    "endTime": "1:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Brady Lin",
        "hours": 0.5,
        "startMins": 780,
        "endMins": 810
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000034000
  },
  {
    "id": "log_sheet_row_033",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Lamy",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000033000
  },
  {
    "id": "log_sheet_row_032",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Elijah G.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Jacob Lee",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000032000
  },
  {
    "id": "log_sheet_row_031",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Yoni",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 720,
    "endMins": 810,
    "startTime": "12:00 PM",
    "endTime": "1:30 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Reed Rimmer",
        "hours": 1.5,
        "startMins": 720,
        "endMins": 810
      }
    ],
    "totalHours": 1.5,
    "notes": "",
    "createdAt": 1700000031000
  },
  {
    "id": "log_sheet_row_030",
    "type": "session_log",
    "imported": true,
    "date": "2026-11-07",
    "studentName": "Layden",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 720,
    "endMins": 810,
    "startTime": "12:00 PM",
    "endTime": "1:30 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Reed Rimmer",
        "hours": 1.5,
        "startMins": 720,
        "endMins": 810
      }
    ],
    "totalHours": 1.5,
    "notes": "",
    "createdAt": 1700000030000
  },
  {
    "id": "log_sheet_row_029",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-31",
    "studentName": "Elijah M.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      },
      {
        "name": "Avi O.",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000029000
  },
  {
    "id": "log_sheet_row_028",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-31",
    "studentName": "Kabir P.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000028000
  },
  {
    "id": "log_sheet_row_027",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-24",
    "studentName": "Mila Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      },
      {
        "name": "Andrew Ryan",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      },
      {
        "name": "Brady Lin",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000027000
  },
  {
    "id": "log_sheet_row_026",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-24",
    "studentName": "Elijah M.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      },
      {
        "name": "Andrew Ryan",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      },
      {
        "name": "Brady Lin",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000026000
  },
  {
    "id": "log_sheet_row_025",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-17",
    "studentName": "Zevdi W.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 930,
    "endMins": 975,
    "startTime": "3:30 PM",
    "endTime": "4:15 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Olivia Ahn",
        "hours": 1.0,
        "startMins": 930,
        "endMins": 975
      },
      {
        "name": "Reed Rimmer",
        "hours": 1.0,
        "startMins": 930,
        "endMins": 975
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000025000
  },
  {
    "id": "log_sheet_row_024",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-17",
    "studentName": "Bizen",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 930,
    "endMins": 960,
    "startTime": "3:30 PM",
    "endTime": "4:00 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Johnanathan Kim",
        "hours": 0.5,
        "startMins": 930,
        "endMins": 960
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000024000
  },
  {
    "id": "log_sheet_row_023",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-17",
    "studentName": "Arjun",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math / English",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Somesh Ambarkar",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000023000
  },
  {
    "id": "log_sheet_row_022",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-17",
    "studentName": "Sai A.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 930,
    "startTime": "2:30 PM",
    "endTime": "3:30 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Johnanathan Kim",
        "hours": 1.0,
        "startMins": 870,
        "endMins": 930
      },
      {
        "name": "Olivia Ahn",
        "hours": 1.0,
        "startMins": 870,
        "endMins": 930
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000022000
  },
  {
    "id": "log_sheet_row_021",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-17",
    "studentName": "Gavin King",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 870,
    "startTime": "2:00 PM",
    "endTime": "2:30 PM",
    "durationHours": 0.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 0.5,
        "startMins": 840,
        "endMins": 870
      }
    ],
    "totalHours": 0.5,
    "notes": "",
    "createdAt": 1700000021000
  },
  {
    "id": "log_sheet_row_020",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-17",
    "studentName": "Elijah M.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Somesh Ambarkar",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000020000
  },
  {
    "id": "log_sheet_row_019",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-16",
    "studentName": "Jaydarshan",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 780,
    "endMins": 840,
    "startTime": "1:00 PM",
    "endTime": "2:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 780,
        "endMins": 840
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000019000
  },
  {
    "id": "log_sheet_row_018",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-10",
    "studentName": "Zevdi W.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 915,
    "endMins": 960,
    "startTime": "3:15 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000018000
  },
  {
    "id": "log_sheet_row_017",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-10",
    "studentName": "Bizen",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 915,
    "endMins": 960,
    "startTime": "3:15 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Somesh Ambarkar",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000017000
  },
  {
    "id": "log_sheet_row_016",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-10",
    "studentName": "Mila Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi O.",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000016000
  },
  {
    "id": "log_sheet_row_015",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-10",
    "studentName": "Sai A.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 875,
    "endMins": 960,
    "startTime": "2:35 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Jakub Halasko",
        "hours": 1.5,
        "startMins": 875,
        "endMins": 960
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 1.5,
        "startMins": 875,
        "endMins": 960
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000015000
  },
  {
    "id": "log_sheet_row_014",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-10",
    "studentName": "Gavin King",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 915,
    "startTime": "2:00 PM",
    "endTime": "3:15 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      },
      {
        "name": "Avi O.",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      },
      {
        "name": "Jakub Halasko",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      }
    ],
    "totalHours": 4.5,
    "notes": "",
    "createdAt": 1700000014000
  },
  {
    "id": "log_sheet_row_013",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-10",
    "studentName": "Dylan K.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 915,
    "startTime": "2:00 PM",
    "endTime": "3:15 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Somesh Ambarkar",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000013000
  },
  {
    "id": "log_sheet_row_012",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-03",
    "studentName": "Zevdi W.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 915,
    "endMins": 975,
    "startTime": "3:15 PM",
    "endTime": "4:15 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 975
      },
      {
        "name": "Reed Rimmer",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 975
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000012000
  },
  {
    "id": "log_sheet_row_011",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-03",
    "studentName": "Bizen",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 915,
    "endMins": 975,
    "startTime": "3:15 PM",
    "endTime": "4:15 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 975
      },
      {
        "name": "Jakub Halasko",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 975
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 975
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000011000
  },
  {
    "id": "log_sheet_row_010",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-03",
    "studentName": "Arjun",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 945,
    "startTime": "2:30 PM",
    "endTime": "3:45 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.5,
        "startMins": 870,
        "endMins": 945
      },
      {
        "name": "Reed Rimmer",
        "hours": 1.5,
        "startMins": 870,
        "endMins": 945
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000010000
  },
  {
    "id": "log_sheet_row_009",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-03",
    "studentName": "Gavin King",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 885,
    "startTime": "2:00 PM",
    "endTime": "2:45 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 885
      },
      {
        "name": "Reed Rimmer",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 885
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000009000
  },
  {
    "id": "log_sheet_row_008",
    "type": "session_log",
    "imported": true,
    "date": "2026-10-03",
    "studentName": "Elijah M.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 900,
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Jakub Halasko",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      },
      {
        "name": "Somesh Ambarkar",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 840,
        "endMins": 900
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000008000
  },
  {
    "id": "log_sheet_row_007",
    "type": "session_log",
    "imported": true,
    "date": "2026-09-19",
    "studentName": "Mila Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000007000
  },
  {
    "id": "log_sheet_row_006",
    "type": "session_log",
    "imported": true,
    "date": "2026-09-19",
    "studentName": "Sai A.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 870,
    "endMins": 930,
    "startTime": "2:30 PM",
    "endTime": "3:30 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 870,
        "endMins": 930
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000006000
  },
  {
    "id": "log_sheet_row_005",
    "type": "session_log",
    "imported": true,
    "date": "2026-09-12",
    "studentName": "Mila Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000005000
  },
  {
    "id": "log_sheet_row_004",
    "type": "session_log",
    "imported": true,
    "date": "2026-09-12",
    "studentName": "Arjun",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Pre-algebra",
    "startMins": 900,
    "endMins": 960,
    "startTime": "3:00 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      },
      {
        "name": "Jakub Halasko",
        "hours": 1.0,
        "startMins": 900,
        "endMins": 960
      }
    ],
    "totalHours": 2.0,
    "notes": "",
    "createdAt": 1700000004000
  },
  {
    "id": "log_sheet_row_003",
    "type": "session_log",
    "imported": true,
    "date": "2026-09-05",
    "studentName": "Mila Floyd",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 915,
    "endMins": 960,
    "startTime": "3:15 PM",
    "endTime": "4:00 PM",
    "durationHours": 1.0,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.0,
        "startMins": 915,
        "endMins": 960
      }
    ],
    "totalHours": 1.0,
    "notes": "",
    "createdAt": 1700000003000
  },
  {
    "id": "log_sheet_row_002",
    "type": "session_log",
    "imported": true,
    "date": "2026-09-05",
    "studentName": "Samantha B.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math",
    "startMins": 840,
    "endMins": 915,
    "startTime": "2:00 PM",
    "endTime": "3:15 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      },
      {
        "name": "Joel Park",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000002000
  },
  {
    "id": "log_sheet_row_001",
    "type": "session_log",
    "imported": true,
    "date": "2026-09-05",
    "studentName": "Sai A.",
    "studentName2": "",
    "twoOnOne": false,
    "studentsCount": 1,
    "subject": "Math; Math Olympiad",
    "startMins": 840,
    "endMins": 915,
    "startTime": "2:00 PM",
    "endTime": "3:15 PM",
    "durationHours": 1.5,
    "tutors": [
      {
        "name": "Joel Park",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 1.5,
        "startMins": 840,
        "endMins": 915
      }
    ],
    "totalHours": 3.0,
    "notes": "",
    "createdAt": 1700000001000
  },
  {
    "id": "shift_sheet_2026-11-15_1-3",
    "type": "shift_log",
    "imported": true,
    "date": "2026-11-15",
    "shiftBlock": "1-3",
    "shiftLabel": "1\u20133 PM",
    "shiftLead": "Tej Dhaliwal",
    "startMins": 780,
    "endMins": 900,
    "tutors": [
      {
        "name": "Brady Lin",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Finn Tofigh",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Nehemiah Shin",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Upraj Mata",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      }
    ],
    "notes": "",
    "createdAt": 1700000100000,
    "totalHours": 10.0
  },
  {
    "id": "shift_sheet_2026-11-21_3-5",
    "type": "shift_log",
    "imported": true,
    "date": "2026-11-21",
    "shiftBlock": "3-5",
    "shiftLabel": "3\u20135 PM",
    "shiftLead": "Finn Tofigh",
    "startMins": 900,
    "endMins": 1020,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      },
      {
        "name": "Sankarsh Velga",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      },
      {
        "name": "Somesh Ambarkar",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      }
    ],
    "notes": "",
    "createdAt": 1700000101000,
    "totalHours": 6.0
  },
  {
    "id": "shift_sheet_2026-11-21_1-3",
    "type": "shift_log",
    "imported": true,
    "date": "2026-11-21",
    "shiftBlock": "1-3",
    "shiftLabel": "1\u20133 PM",
    "shiftLead": "Tej Dhaliwal",
    "startMins": 780,
    "endMins": 900,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Jacob Lee",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Sam Patoski",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      }
    ],
    "notes": "",
    "createdAt": 1700000102000,
    "totalHours": 8.0
  },
  {
    "id": "shift_sheet_2026-12-05_1-3",
    "type": "shift_log",
    "imported": true,
    "date": "2026-12-05",
    "shiftBlock": "1-3",
    "shiftLabel": "1\u20133 PM",
    "shiftLead": "Tej Dhaliwal",
    "startMins": 780,
    "endMins": 900,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Brady Lin",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Finn Tofigh",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Upraj Mata",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      }
    ],
    "notes": "",
    "createdAt": 1700000103000,
    "totalHours": 10.0
  },
  {
    "id": "shift_sheet_2026-12-05_3-5",
    "type": "shift_log",
    "imported": true,
    "date": "2026-12-05",
    "shiftBlock": "3-5",
    "shiftLabel": "3\u20135 PM",
    "shiftLead": "Finn Tofigh",
    "startMins": 900,
    "endMins": 1020,
    "tutors": [
      {
        "name": "Colin Campbell",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      },
      {
        "name": "Finn Tofigh",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      },
      {
        "name": "Nehemiah Shin",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      }
    ],
    "notes": "",
    "createdAt": 1700000104000,
    "totalHours": 6.0
  },
  {
    "id": "shift_sheet_2026-12-12_1-3",
    "type": "shift_log",
    "imported": true,
    "date": "2026-12-12",
    "shiftBlock": "1-3",
    "shiftLabel": "1\u20133 PM",
    "shiftLead": "Finn Tofigh",
    "startMins": 780,
    "endMins": 900,
    "tutors": [
      {
        "name": "Avi Dhaliwal",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      },
      {
        "name": "Tej Dhaliwal",
        "hours": 2.0,
        "startMins": 780,
        "endMins": 900,
        "partial": false
      }
    ],
    "notes": "Colin Called and cancelled, Jacob Cancelled",
    "createdAt": 1700000105000,
    "totalHours": 4.0
  },
  {
    "id": "shift_sheet_2026-12-12_3-5",
    "type": "shift_log",
    "imported": true,
    "date": "2026-12-12",
    "shiftBlock": "3-5",
    "shiftLabel": "3\u20135 PM",
    "shiftLead": "Finn Tofigh",
    "startMins": 900,
    "endMins": 1020,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      },
      {
        "name": "Nehemiah Shin",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      },
      {
        "name": "Reed Rimmer",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      },
      {
        "name": "Sankarsh Velga",
        "hours": 2.0,
        "startMins": 900,
        "endMins": 1020,
        "partial": false
      }
    ],
    "notes": "",
    "createdAt": 1700000106000,
    "totalHours": 8.0
  },
  {
    "id": "shift_sheet_outreach_2026-12-09_1",
    "type": "shift_log",
    "imported": true,
    "date": "2026-12-09",
    "shiftBlock": "outreach",
    "shiftLabel": "TRES sci fair",
    "shiftLead": "School STEM fair / outreach table",
    "startMins": 1080,
    "endMins": 1200,
    "tutors": [
      {
        "name": "Finn Tofigh",
        "hours": 2.0,
        "startMins": 1080,
        "endMins": 1200,
        "partial": false
      },
      {
        "name": "Sankarsh Velga",
        "hours": 2.0,
        "startMins": 1080,
        "endMins": 1200,
        "partial": false
      }
    ],
    "notes": "School STEM fair / outreach table \u2014 TRES sci fair",
    "createdAt": 1700000200000,
    "totalHours": 4.0
  }
];
