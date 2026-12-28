import { useEffect, useState } from 'react'
import { getIssuerProfileForCurrentUser, type IssuerProfile } from './issuerProfile'

interface IssuerProfileState {
  profile: IssuerProfile | null
  isLoading: boolean
  error: string | null
}

export function useIssuerProfile(): IssuerProfileState {
  const [state, setState] = useState<IssuerProfileState>({ profile: null, isLoading: true, error: null })

  useEffect(() => {
    let active = true

    async function load() {
      try {
        const profile = await getIssuerProfileForCurrentUser()
        if (active) setState({ profile, isLoading: false, error: null })
      } catch (error) {
        if (active) {
          setState({
            profile: null,
            isLoading: false,
            error: error instanceof Error ? error.message : 'No se pudieron cargar los datos del emisor.',
          })
        }
      }
    }

    void load()
    return () => { active = false }
  }, [])

  return state
}
