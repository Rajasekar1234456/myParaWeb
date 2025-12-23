// Utility functions for modal management

export const showFreeQuestionsOverModal = () => {
  // This function can be called when user has used all 3 free questions
  // It should redirect to the free questions over modal
  window.location.href = '/free-questions-over';
};

export const showTrialEndedModal = () => {
  // This function can be called when user's 7-day trial has ended
  // It should redirect to the trial ended modal
  window.location.href = '/trial-ended';
};

export const showSignupModal = () => {
  // This function can be called to show the signup modal
  window.location.href = '/signup';
};

export const showViewPlans = () => {
  // This function can be called to show the view plans page
  window.location.href = '/view-plans';
};

export const showShareModal = () => {
  // This function can be called to show the share modal
  window.location.href = '/share';
};

// Example usage in your existing components:
// import { showFreeQuestionsOverModal, showShareModal } from '../utils/modalUtils';
// 
// // When user exceeds free questions limit:
// if (userQuestionsCount >= 3) {
//   showFreeQuestionsOverModal();
// }
//
// // When user's trial ends:
// if (isTrialExpired) {
//   showTrialEndedModal();
// }
//
// // When user clicks share button:
// if (shareButtonClicked) {
//   showShareModal();
// }
