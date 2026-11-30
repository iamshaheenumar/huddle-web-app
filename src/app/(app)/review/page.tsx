import { AutologGate } from '@/features/autolog/autologUi/AutologUi'
import ReviewList from '@/features/autolog/reviewList/ReviewList'

// Static shell: Apple Pay payments waiting for a category, loaded on the client.
export default function ReviewPage() {
  return (
    <AutologGate>
      <ReviewList />
    </AutologGate>
  )
}
