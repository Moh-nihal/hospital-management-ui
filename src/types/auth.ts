/** Application user (login body + JWT-derived). */
export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** Raw API body for external JWT login. */
export interface LoginResponseBody {
  Id?: string | number;
  FirstName?: string;
  LastName?: string;
  Email?: string;
  JWTtoken?: string;
  jwtToken?: string;
  refresh_token?: string;
  refreshToken?: string;
}

/** Typical `sys/api.v1` envelope. */
export interface LoginResponse {
  Status?: [number, string] | number | string;
  Body?: LoginResponseBody;
  /** Some stacks return the body at the top level. */
  JWTtoken?: string;
  jwtToken?: string;
  refresh_token?: string;
}
