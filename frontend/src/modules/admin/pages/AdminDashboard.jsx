
import AdminSidebar from '../components/AdminSidebar'
import '../Admin.css'

// Temporary sample data.
// We will connect this to Django later.
const universityData = [
  {
    id: 1,
    name: 'Green Valley University',
    email: 'info@greenvalley.edu',
    location: 'India',
    status: 'Active',
  },
  {
    id: 2,
    name: 'Northshore Institute',
    email: 'info@northshore.edu',
    location: 'Canada',
    status: 'Pending',
  },
  {
    id: 3,
    name: 'Central Tech University',
    email: 'info@centraltech.edu',
    location: 'India',
    status: 'Active',
  },
  {
    id: 4,
    name: 'Westbridge University',
    email: 'info@westbridge.edu',
    location: 'United Kingdom',
    status: 'Suspended',
  },
]

const statistics = [
  {
    title: 'Total Universities',
    value: '24',
    description: 'Registered university accounts',
    icon: '🏛',
    color: 'green',
  },
  {
    title: 'Active Universities',
    value: '18',
    description: 'Currently active accounts',
    icon: '✓',
    color: 'blue',
  },
  {
    title: 'Pending Approval',
    value: '4',
    description: 'Waiting for approval',
    icon: '◷',
    color: 'orange',
  },
  {
    title: 'Suspended',
    value: '2',
    description: 'Inactive university accounts',
    icon: '⊘',
    color: 'red',
  },
]

function AdminDashboard() {
  return (
    <div className="admin-dashboard">

      <AdminSidebar />

      <main className="admin-main">

        {/* Top Navigation */}
        <header className="admin-topbar">
          <div>
            <span className="admin-top-label">ADMINISTRATION</span>
            <h1>Dashboard</h1>
          </div>

          <div className="topbar-profile">
            <div className="admin-avatar">A</div>
            <div>
              <strong>Admin</strong>
              <span>Administrator</span>
            </div>
          </div>
        </header>

        {/* Dashboard Content */}
        <div className="admin-content">

          <section className="admin-welcome">
            <div>
              <h2>Welcome, Admin!</h2>
              <p>
                Here's an overview of your EDUCONNECT platform.
              </p>
            </div>

            <span className="demo-label">Sample Dashboard</span>
          </section>

          {/* Statistics */}
          <section className="statistics-grid">

            {statistics.map((item) => (
              <div className="statistics-card" key={item.title}>

                <div className="statistics-card-top">
                  <span>{item.title}</span>

                  <div className={`statistics-icon ${item.color}`}>
                    {item.icon}
                  </div>
                </div>

                <h3>{item.value}</h3>
                <p>{item.description}</p>

              </div>
            ))}

          </section>

          {/* Recent Universities */}
          <section className="university-table-section">

            <div className="table-heading">
              <div>
                <h2>Recent University Accounts</h2>
                <p>Overview of recently registered universities.</p>
              </div>

              <span className="sample-count">
                4 sample records
              </span>
            </div>

            <div className="table-responsive">
              <table className="university-table">

                <thead>
                  <tr>
                    <th>University Name</th>
                    <th>Email Address</th>
                    <th>Country</th>
                    <th>Account Status</th>
                  </tr>
                </thead>

                <tbody>
                  {universityData.map((university) => (
                    <tr key={university.id}>
                      <td className="university-name">
                        {university.name}
                      </td>

                      <td>{university.email}</td>

                      <td>{university.location}</td>

                      <td>
                        <span
                          className={`status-badge ${university.status.toLowerCase()}`}
                        >
                          {university.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>

              </table>
            </div>

            <p className="sample-data-note">
              Note: These are illustrative records. Live university
              information will be loaded from Django later.
            </p>

          </section>

        </div>

      </main>
    </div>
  )
}

export default AdminDashboard
