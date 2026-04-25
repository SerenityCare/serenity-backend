import { insertContactSubmission } from "../repositories/contact.repo.js";

export async function createContactSubmission(req, res) {
  try {
    const payload = req.body;

    const result = await insertContactSubmission(payload);

    if (!result?.id) {
      return res.status(500).json({
        success: false,
        error: "Failed to save contact message"
      });
    }

    res.json({
      success: true,
      submission: result
    });

  } catch (err) {
    console.error("CONTACT ERROR:", err);
    res.status(500).json({
      success: false,
      error: "Server error"
    });
  }
}