package com.socialimperialism.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionLogicTest {
    private fun sanitize(id: String?): String? {
        if (id.isNullOrBlank() || id.startsWith("camp_")) return null
        return id
    }

    @Test
    fun rejectsLogicalCampaignIds() {
        assertNull(sanitize("camp_default"))
        assertEquals("proj_1", sanitize("proj_1"))
    }

    @Test
    fun staleProjectMessagesAreDetected() {
        val msg = "Project not found or not authorized for this organization"
        assertTrue(msg.contains("project not found", ignoreCase = true))
        assertFalse("Invalid email".contains("project not found", ignoreCase = true))
    }
}
