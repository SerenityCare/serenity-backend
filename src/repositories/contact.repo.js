import { insertRows } from "../config/db.js";

export async function insertContactSubmission(data) {
  const rows = [
    {
      slug: `contact-${Date.now()}`,
      first_name: data.first_name || null,
      last_name: data.last_name || null,
      full_name: data.full_name || null,
      email: data.email || null,
      subject: data.subject || null,
      message: data.message || null,
      status: "new"
    }
  ];

  const result = await insertRows("contact_form_submissions", rows);

  return result[0];
}