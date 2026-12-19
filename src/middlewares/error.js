export function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.path}` });
}

export function errorHandler(error, req, res, next) {
  const duplicate = error.code === 11000;
  const status = duplicate ? 409 : error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({
    success: false,
    message: duplicate
      ? "This record already exists"
      : status >= 500
        ? "Something went wrong on our side. Please try again."
        : error.message,
  });
}
