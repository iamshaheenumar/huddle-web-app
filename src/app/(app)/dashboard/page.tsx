import DashboardHeader from '@/features/dashboard/dashboardHeader/DashboardHeader'
import BudgetHeroCard from '@/features/dashboard/budgetHeroCard/BudgetHeroCard'
import DayTransactionsSection from '@/features/dashboard/dayTransactionsSection/DayTransactionsSection'
import BudgetRings from '@/features/dashboard/budgetRings/BudgetRings'
import ComingUp from '@/features/dashboard/comingUp/ComingUp'
import MembersSection from '@/features/dashboard/membersSection/MembersSection'
import EmptyBudget from '@/features/dashboard/emptyBudget/EmptyBudget'
import GettingStarted from '@/features/dashboard/gettingStarted/GettingStarted'
import { HomeNudge, ReviewBanner } from '@/features/autolog/entryPoints/EntryPoints'

// Static shell: each section reads the client query cache and shows its own
// skeleton only until it has data. Kept short: the month, what needs sorting,
// budgets at a glance, the week ahead and today. The rest is on Plan and History.
export default function DashboardPage() {
  return (
    <div className="flex flex-col pb-7">
      <DashboardHeader />
      <BudgetHeroCard />
      <ReviewBanner />
      <HomeNudge />
      <GettingStarted />
      <BudgetRings />
      <EmptyBudget />
      <ComingUp />
      <DayTransactionsSection />
      <MembersSection />
    </div>
  )
}
