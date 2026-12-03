import { useState } from 'react'
import '../App.css'

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  function handleSubmit(event) {
    event.preventDefault()
    console.log('Login submitted:', email)
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>EDUCONNECT</h1>
        <h2>Welcome Back</h2>
        <p>Login to access your account.</p>

        <form onSubmit={handleSubmit}>
          <label>Email Address</label>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Enter your email"
            required
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            required
          />

          <button type="submit" className="primary-button">Login</button>
        </form>
      </div>
    </div>
  )
}

export default Login