import { Hono } from 'hono';

const cmsRoutes = new Hono();

// Mocked Announcements
cmsRoutes.get('/announcements', (c) => {
  return c.json({
    data: [
      {
        id: 1,
        attributes: {
          title: "Welcome to Silicon Institute!",
          body: "Induction begins tomorrow at 9 AM in the main auditorium. Please bring your AttendX QR codes.",
          building: "Main Auditorium",
          floor: "GF",
          active: true,
          expires_at: null
        }
      },
      {
        id: 2,
        attributes: {
          title: "Stairwell B Closed for Maintenance",
          body: "Please use Stairwell A to access the second floor of the ECE building today.",
          building: "ECE Building 1",
          floor: null,
          active: true,
          expires_at: "2026-08-01T00:00:00Z"
        }
      }
    ]
  });
});

export default cmsRoutes;
