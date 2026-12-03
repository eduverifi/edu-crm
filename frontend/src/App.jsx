
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Login from './pages/Login'
import AdminDashboard from './modules/admin/pages/AdminDashboard'
import './App.css'

function HomePage() {
  return (
    <div className="website">

      {/* Navigation */}
      <header className="navbar">
        <a href="/" className="brand">
          <span className="brand-icon">E</span>
          EDUCONNECT
        </a>

        <nav className="nav-links">
          <a href="#home">Home</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
        </nav>

        <a href="/login" className="nav-login">
          Login
        </a>
      </header>

      {/* Hero Section */}
      <section className="hero-section" id="home">
        <div className="hero-content">

          <span className="hero-label">
            YOUR UNIVERSITY APPLICATION PARTNER
          </span>

          <h1>
            Your Future Starts
            <span> With EDUCONNECT.</span>
          </h1>

          <p>
            Discover universities, explore courses, submit applications
            and track your admission journey through one simple platform.
          </p>

          <div className="hero-buttons">
            <a href="/login" className="primary-button">
              Get Started →
            </a>

            <a href="#about" className="secondary-button">
              Learn More
            </a>
          </div>

          <div className="hero-note">
            <span>✓</span> One platform for students and universities
          </div>

        </div>

        <div className="hero-visual">
          <div className="visual-card">
            <div className="visual-icon">🎓</div>
            <h3>Start Your Journey</h3>
            <p>Connect with universities and take your next step.</p>

            <div className="visual-line"></div>

            <div className="visual-bottom">
              <span>EDUCONNECT</span>
              <span>Explore • Apply • Track</span>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section className="about-section" id="about">
        <div className="section-heading">
          <span className="section-label">ABOUT EDUCONNECT</span>
          <h2>Everything in One Place</h2>
          <p>
            A central platform connecting students, universities and
            administrators to simplify the admission process.
          </p>
        </div>

        <div className="feature-grid">

          <div className="feature-card">
            <div className="feature-icon">🌍</div>
            <h3>Explore Universities</h3>
            <p>
              Discover universities and available academic opportunities.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📝</div>
            <h3>Easy Applications</h3>
            <p>
              Submit applications and manage your admission information.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📊</div>
            <h3>Track Progress</h3>
            <p>
              Follow your application status and receive updates.
            </p>
          </div>

        </div>
      </section>

      {/* Footer */}
      <footer className="footer" id="contact">
        <div className="footer-brand">
          <span className="brand-icon">E</span>
          EDUCONNECT
        </div>

        <p>
          Connecting students and universities through a simpler
          admission journey.
        </p>

        <span className="copyright">
          © 2026 EDUCONNECT. All rights reserved.
        </span>
      </footer>

    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
