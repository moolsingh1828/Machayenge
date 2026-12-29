export function validateEmail(email) {
  return typeof email === "string" &&
    /^[^\s@\\]+@[^\s@.\\]+(?:\.[^\s@.\\]+)+$/.test(email);
}

export function validatePassword(password) {
  return typeof password === "string" &&
    password.length >= 8 && password.trim().length > 0;
}

export function validateLogin(email, password) {
  return validateEmail(email) && validatePassword(password);
}
