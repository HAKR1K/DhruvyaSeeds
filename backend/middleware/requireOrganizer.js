function requireOrganizer(req, res, next) {
  if (req.auth.role !== "organizer") {
    return res
      .status(403)
      .json({ error: "Only an Organizer can perform this action." });
  }
  return next();
}

module.exports = requireOrganizer;
